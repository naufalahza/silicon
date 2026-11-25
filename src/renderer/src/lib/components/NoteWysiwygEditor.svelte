<script>
  import { onDestroy, tick } from 'svelte'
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
    Undo2,
    Redo2,
    Eye,
    FileText,
    Code2,
    Save,
    Check,
    Plus,
    X,
    MoreHorizontal,
    Trash2,
    Copy,
    FolderSync,
    Tag,
    Sparkles,
    Hash
  } from 'lucide-svelte'
  import {
    parseNoteDocument,
    serializeNoteDocument,
    markdownToEditorHtml,
    markdownToReadHtml,
    editorDomToMarkdown,
    renderKatexHtml,
    buildCodeBlockHtml,
    buildMathBlockHtml,
    buildInlineMathHtml,
    buildWikilinkHtml,
    computeNoteStats
  } from '$lib/markdown/noteSerializer.js'
  import { renderEnhancedKatexHtml } from '$lib/markdown/mathUtils.js'
  import { mathHoverPreview } from '$lib/markdown/mathHover.js'
  import { getCompactInlineMathHover } from '$lib/stores/mathPreferences.svelte.js'

  let {
    note,
    workspacePath = '',
    fields = [],
    allNotes = [],
    onSaved = () => {},
    onDirtyChange = () => {},
    onOpenWikilink = () => {},
    onDeleted = () => {},
    onNotify = () => {}
  } = $props()

  // Mode tampilan: 'visual' (WYSIWYG) | 'source' (Markdown) | 'read' (Pratinjau)
  let editorMode = $state('visual')

  // State dokumen yang sedang diedit
  let loadedNotePath = $state(null)
  let frontmatter = $state({
    title: '',
    tags: [],
    mastery: '',
    links: [],
    extraLines: []
  })
  let markdownBody = $state('')
  let isDirty = $state(false)
  let saveState = $state('saved') // 'saved' | 'saving' | 'dirty' | 'error'
  let lastSavedContent = $state('')

  // Element refs
  let editorEl = $state(null)
  let editorScrollEl = $state(null)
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
    selectedIndex: 0
  })

  // Interactive KaTeX Math Popover
  let mathPopover = $state({
    visible: false,
    top: 0,
    left: 0,
    latex: '',
    displayMode: false,
    targetEl: null // null = insert baru, HTMLElement = edit existing
  })

  // Link Insert Popover
  let linkPopover = $state({
    visible: false,
    top: 0,
    left: 0,
    text: '',
    url: ''
  })

  let savedSelectionRange = null
  let autoSaveTimer = null

  const MASTERY_CYCLE = ['BELUM DIUJI', 'PEMULA', 'MENENGAH', 'MAHIR']

  const SLASH_COMMANDS = [
    { id: 'h1', label: 'Heading 1', desc: 'Judul bagian utama', keywords: 'h1 heading judul besar', icon: Heading1 },
    { id: 'h2', label: 'Heading 2', desc: 'Subjudul bagian', keywords: 'h2 heading subjudul', icon: Heading2 },
    { id: 'h3', label: 'Heading 3', desc: 'Subjudul kecil', keywords: 'h3 heading kecil', icon: Heading3 },
    { id: 'bullet', label: 'Daftar Poin', desc: 'Daftar tidak berurutan', keywords: 'bullet list daftar poin ul', icon: List },
    { id: 'ordered', label: 'Daftar Bernomor', desc: 'Daftar berurutan 1, 2, 3', keywords: 'numbered ordered list angka ol', icon: ListOrdered },
    { id: 'task', label: 'Daftar Periksa', desc: 'Checklist tugas interaktif', keywords: 'todo task checklist centang', icon: ListTodo },
    { id: 'quote', label: 'Kutipan', desc: 'Blok kutipan atau catatan penting', keywords: 'quote blockquote kutipan callout', icon: Quote },
    { id: 'code', label: 'Blok Kode', desc: 'Kode dengan pilihan bahasa', keywords: 'code kode snippet program', icon: FileCode2 },
    { id: 'math-block', label: 'Rumus Matematika (Blok)', desc: 'Persamaan LaTeX terpusat', keywords: 'math latex rumus persamaan katex', icon: Sigma },
    { id: 'math-inline', label: 'Rumus Inline', desc: 'Persamaan LaTeX di dalam baris', keywords: 'inline math rumus kecil', icon: Sigma },
    { id: 'wikilink', label: 'Tautan Catatan [[...]]', desc: 'Hubungkan ke catatan lain di graf', keywords: 'wikilink link catatan koneksi graf', icon: Link2 },
    { id: 'table', label: 'Tabel', desc: 'Sisipkan tabel 3 kolom', keywords: 'table tabel grid', icon: Table },
    { id: 'divider', label: 'Garis Pemisah', desc: 'Pembatas horizontal antar bagian', keywords: 'divider hr garis pemisah', icon: Minus }
  ]

  const MATH_SNIPPETS = [
    { label: 'Pecahan', code: '\\frac{a}{b}' },
    { label: 'Sigma', code: '\\sum_{i=1}^{n} x_i' },
    { label: 'Integral', code: '\\int_{a}^{b} f(x)\\,dx' },
    { label: 'Akar', code: '\\sqrt{x^2 + y^2}' },
    { label: 'Big-O', code: 'O(n \\log n)' },
    { label: 'Limit', code: '\\lim_{x \\to \\infty} f(x)' }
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
          (n.field || '').toLowerCase().includes(q)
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

  function getMasteryBadgeClass(mastery) {
    const m = String(mastery || '').toUpperCase()
    if (m === 'MAHIR') return 'bg-[var(--accent-green)]/15 text-[var(--accent-green)] border-[var(--accent-green)]/30'
    if (m === 'MENENGAH') return 'bg-[var(--accent-yellow)]/15 text-[var(--accent-yellow)] border-[var(--accent-yellow)]/30'
    if (m === 'PEMULA') return 'bg-[var(--accent-blue)]/15 text-[var(--accent-blue)] border-[var(--accent-blue)]/30'
    return 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-color)]'
  }

  function buildFullMarkdown() {
    return serializeNoteDocument(frontmatter, markdownBody)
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
    clearTimeout(autoSaveTimer)
    loadedNotePath = targetNote.path
    const fallbackTitle = (targetNote.fileName || 'Tanpa Judul').replace(/\.md$/i, '')
    const parsed = parseNoteDocument(targetNote.content || '', fallbackTitle)
    frontmatter = parsed.frontmatter
    markdownBody = parsed.body
    lastSavedContent = targetNote.content || ''
    isDirty = false
    saveState = 'saved'
    onDirtyChange(targetNote.path, false)
    closeAllPopovers()
    await hydrateVisualDom()
    const isUntitledEmpty =
      !parsed.body.trim() && /^Catatan Baru(\s+\d+)?$/i.test(parsed.frontmatter.title || '')
    if (isUntitledEmpty && editorMode !== 'read') {
      await tick()
      titleInputEl?.focus()
      titleInputEl?.select()
    }
  }

  $effect(() => {
    if (note?.path && note.path !== loadedNotePath) {
      loadNoteIntoEditor(note)
    }
  })

  function closeAllPopovers() {
    bubbleMenu = { visible: false, top: 0, left: 0 }
    slashMenu = { visible: false, top: 0, left: 0, query: '', selectedIndex: 0 }
    wikiMenu = { visible: false, top: 0, left: 0, query: '', selectedIndex: 0 }
    mathPopover = { visible: false, top: 0, left: 0, latex: '', displayMode: false, targetEl: null }
    linkPopover = { visible: false, top: 0, left: 0, text: '', url: '' }
    isMoreMenuOpen = false
    isConfirmingDelete = false
  }

  function markDirtyAndScheduleSave() {
    if (!note?.path) return
    isDirty = true
    saveState = 'dirty'
    onDirtyChange(note.path, true)

    clearTimeout(autoSaveTimer)
    autoSaveTimer = setTimeout(() => {
      persistNote(false)
    }, 900)
  }

  function syncMarkdownFromDom() {
    if (!editorEl || editorMode !== 'visual') return
    markdownBody = editorDomToMarkdown(editorEl)
    markDirtyAndScheduleSave()
  }

  export async function flushSave() {
    if (isDirty) {
      await persistNote(false)
    }
  }

  async function persistNote(renameFile = false) {
    if (!note?.path || !workspacePath) return
    clearTimeout(autoSaveTimer)

    if (editorMode === 'visual' && editorEl) {
      markdownBody = editorDomToMarkdown(editorEl)
    }

    const fullContent = buildFullMarkdown()
    if (!renameFile && fullContent === lastSavedContent && !isDirty) {
      saveState = 'saved'
      return
    }

    saveState = 'saving'
    try {
      const res = await window.api?.workspace?.saveNote({
        workspacePath,
        filePath: note.path,
        content: fullContent,
        newTitle: frontmatter.title,
        renameFile
      })
      if (res?.note) {
        lastSavedContent = fullContent
        loadedNotePath = res.note.path
        isDirty = false
        saveState = 'saved'
        onDirtyChange(res.note.path, false)
        onSaved({
          previousPath: note.path,
          note: {
            ...res.note,
            title: frontmatter.title
          },
          workspaceData: res
        })
        if (renameFile && res.note.path !== note.path) {
          onNotify('Nama file disinkronkan', res.note.fileName)
        }
      }
    } catch (err) {
      saveState = 'error'
      onNotify('Gagal menyimpan catatan', err?.message || 'Tidak dapat menulis perubahan ke disk.')
    }
  }

  async function switchMode(nextMode) {
    if (nextMode === editorMode) return
    if (editorMode === 'visual' && editorEl) {
      markdownBody = editorDomToMarkdown(editorEl)
    }
    closeAllPopovers()
    editorMode = nextMode
    if (nextMode === 'visual') {
      await hydrateVisualDom()
    }
  }

  // =========================================================================
  // Metadata / Properti Handlers (Judul, Topik/Tags, Penguasaan)
  // =========================================================================
  function isDefaultUntitledFile() {
    const baseName = (note?.fileName || '').replace(/\.md$/i, '')
    return /^Catatan Baru(\s+\d+)?$/i.test(baseName)
  }

  function handleTitleInput() {
    markDirtyAndScheduleSave()
  }

  function handleTitleBlur() {
    const cleanTitle = (frontmatter.title || '').trim()
    if (
      cleanTitle &&
      isDefaultUntitledFile() &&
      !/^Catatan Baru(\s+\d+)?$/i.test(cleanTitle)
    ) {
      persistNote(true)
    }
  }

  function handleTitleKeydown(e) {
    if (e.key === 'Enter') {
      e.preventDefault()
      const cleanTitle = (frontmatter.title || '').trim()
      if (
        cleanTitle &&
        isDefaultUntitledFile() &&
        !/^Catatan Baru(\s+\d+)?$/i.test(cleanTitle)
      ) {
        persistNote(true)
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

  function cycleMastery() {
    const current = String(frontmatter.mastery || 'BELUM DIUJI').toUpperCase()
    const idx = MASTERY_CYCLE.indexOf(current)
    const next = MASTERY_CYCLE[(idx + 1) % MASTERY_CYCLE.length]
    frontmatter = {
      ...frontmatter,
      mastery: next
    }
    markDirtyAndScheduleSave()
  }

  // =========================================================================
  // Selection, Caret Positioning & Formatting Commands
  // =========================================================================
  function getRelativeCoordsFromRange(range) {
    if (!range || !editorScrollEl) return { top: 80, left: 40 }
    const rect = range.getBoundingClientRect()
    const containerRect = editorScrollEl.getBoundingClientRect()
    const top = rect.bottom - containerRect.top + editorScrollEl.scrollTop + 6
    const left = Math.max(
      16,
      Math.min(containerRect.width - 280, rect.left - containerRect.left)
    )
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
      if (node.nodeType === Node.ELEMENT_NODE && node.classList?.contains('wysiwyg-code-block')) {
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

  function insertHtmlBlockAtSelection(htmlString, focusSelector = null) {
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

    if (focusSelector) {
      const target = newNode.querySelector(focusSelector)
      if (target) {
        target.focus()
        placeCaretAtEnd(target)
      }
    } else if (newNode.nextElementSibling) {
      placeCaretAtEnd(newNode.nextElementSibling)
    }

    syncMarkdownFromDom()
    return newNode
  }

  function insertCodeBlock(lang = 'plaintext', initialCode = '') {
    insertHtmlBlockAtSelection(buildCodeBlockHtml(lang, initialCode, true), 'pre code')
  }

  function insertTaskItem(initialText = '') {
    const html = `<ul><li class="wysiwyg-task-item" data-checked="false"><label class="wysiwyg-task-check" contenteditable="false"><input type="checkbox" /></label><span class="wysiwyg-task-text">${initialText || '<br>'}</span></li></ul>`
    const ul = insertHtmlBlockAtSelection(html, '.wysiwyg-task-text')
    if (ul) {
      const textSpan = ul.querySelector('.wysiwyg-task-text')
      if (textSpan) placeCaretAtEnd(textSpan)
    }
  }

  function insertTableBlock() {
    const html = `<table><thead><tr><th>Kolom 1</th><th>Kolom 2</th><th>Kolom 3</th></tr></thead><tbody><tr><td><br></td><td><br></td><td><br></td></tr><tr><td><br></td><td><br></td><td><br></td></tr></tbody></table>`
    insertHtmlBlockAtSelection(html, 'tbody td')
  }

  function insertHorizontalRule() {
    insertHtmlBlockAtSelection('<hr />')
  }

  function openMathEditor({ displayMode = false, targetEl = null } = {}) {
    saveCurrentSelection()
    let coords = { top: 90, left: 48 }
    if (targetEl && editorScrollEl) {
      const rect = targetEl.getBoundingClientRect()
      const cRect = editorScrollEl.getBoundingClientRect()
      coords = {
        top: rect.bottom - cRect.top + editorScrollEl.scrollTop + 6,
        left: Math.max(16, Math.min(cRect.width - 360, rect.left - cRect.left))
      }
    } else if (savedSelectionRange) {
      coords = getRelativeCoordsFromRange(savedSelectionRange)
    }

    mathPopover = {
      visible: true,
      top: coords.top,
      left: coords.left,
      latex: targetEl ? targetEl.getAttribute('data-latex') || '' : '',
      displayMode: targetEl ? targetEl.classList.contains('wysiwyg-math-block') : displayMode,
      targetEl
    }
  }

  function applyMathPopover() {
    const cleanLatex = mathPopover.latex.trim()
    if (mathPopover.targetEl) {
      if (!cleanLatex) {
        mathPopover.targetEl.remove()
      } else {
        mathPopover.targetEl.setAttribute('data-latex', cleanLatex)
        mathPopover.targetEl.setAttribute('data-math-latex', cleanLatex)
        if (mathPopover.displayMode) {
          const holder = mathPopover.targetEl.querySelector('.wysiwyg-math-rendered')
          if (holder) holder.innerHTML = renderKatexHtml(cleanLatex, true)
        } else {
          const res = renderEnhancedKatexHtml(cleanLatex, {
            displayMode: false,
            compactInlineFractions: getCompactInlineMathHover()
          })
          mathPopover.targetEl.innerHTML =
            res.html ||
            renderKatexHtml(cleanLatex, false, {
              compactInlineFractions: getCompactInlineMathHover()
            })
          mathPopover.targetEl.classList.toggle('is-compacted-math', Boolean(res.wasCompacted))
        }
      }
    } else if (cleanLatex) {
      if (mathPopover.displayMode) {
        restoreSavedSelection()
        insertHtmlBlockAtSelection(buildMathBlockHtml(cleanLatex, true))
      } else {
        restoreSavedSelection()
        const sel = window.getSelection()
        if (sel && sel.rangeCount > 0) {
          const range = sel.getRangeAt(0)
          const temp = document.createElement('span')
          temp.innerHTML = buildInlineMathHtml(cleanLatex, true, getCompactInlineMathHover())
          const mathNode = temp.firstElementChild
          range.deleteContents()
          range.insertNode(mathNode)
          const space = document.createTextNode('\u00A0')
          mathNode.after(space)
          placeCaretAfterNode(space)
        }
      }
    }

    mathPopover = { visible: false, top: 0, left: 0, latex: '', displayMode: false, targetEl: null }
    syncMarkdownFromDom()
  }

  function deleteMathTarget() {
    if (mathPopover.targetEl) {
      mathPopover.targetEl.remove()
      syncMarkdownFromDom()
    }
    mathPopover = { visible: false, top: 0, left: 0, latex: '', displayMode: false, targetEl: null }
  }

  function openLinkEditor() {
    saveCurrentSelection()
    const selectedText = savedSelectionRange ? savedSelectionRange.toString() : ''
    const coords = savedSelectionRange
      ? getRelativeCoordsFromRange(savedSelectionRange)
      : { top: 90, left: 48 }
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
    let cleanUrl = linkPopover.url.trim()
    if (!cleanUrl) return
    if (!/^https?:\/\//i.test(cleanUrl) && !cleanUrl.startsWith('mailto:')) {
      cleanUrl = `https://${cleanUrl}`
    }
    const label = linkPopover.text.trim() || cleanUrl
    restoreSavedSelection()
    const sel = window.getSelection()
    if (sel && sel.rangeCount > 0) {
      const range = sel.getRangeAt(0)
      const a = document.createElement('a')
      a.href = cleanUrl
      a.target = '_blank'
      a.rel = 'noopener noreferrer'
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

    wikiMenu = { visible: false, top: 0, left: 0, query: '', selectedIndex: 0 }
    syncMarkdownFromDom()
  }

  function triggerWikilinkFromToolbar() {
    if (editorMode !== 'visual' || !editorEl) return
    saveCurrentSelection()
    const coords = savedSelectionRange
      ? getRelativeCoordsFromRange(savedSelectionRange)
      : { top: 80, left: 48 }
    wikiMenu = {
      visible: true,
      top: coords.top,
      left: coords.left,
      query: '',
      selectedIndex: 0
    }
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
      h.innerHTML = rest ? rest : '<br>'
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
      ul.innerHTML = `<li class="wysiwyg-task-item" data-checked="${checked ? 'true' : 'false'}"><label class="wysiwyg-task-check" contenteditable="false"><input type="checkbox"${checked ? ' checked' : ''} /></label><span class="wysiwyg-task-text">${rest || '<br>'}</span></li>`
      block.replaceWith(ul)
      placeCaretAtEnd(ul.querySelector('.wysiwyg-task-text'))
      return true
    }

    // Bullet List: -  or *
    const bulletMatch = text.match(/^[-*]\s(.*)$/)
    if (bulletMatch) {
      const ul = document.createElement('ul')
      const li = document.createElement('li')
      li.innerHTML = bulletMatch[1] || '<br>'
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
      li.innerHTML = orderedMatch[1] || '<br>'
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
      p.innerHTML = quoteMatch[1] || '<br>'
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
        regex: /\[\[([^\]|\n]+)(?:\|([^\]\n]+))?\]\]$/,
        build: (m) => {
          const temp = document.createElement('span')
          temp.innerHTML = buildWikilinkHtml(m[1], m[2] || '', true)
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
        selectedIndex: 0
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
    if (!didBlock) {
      tryApplyInlineMarkdownShortcut()
    }
    detectSlashOrWikiTrigger()
    syncMarkdownFromDom()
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

    // Pintasan keyboard pemformatan
    if (e.ctrlKey || e.metaKey) {
      const key = e.key.toLowerCase()
      if (key === 's') {
        e.preventDefault()
        persistNote(false)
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

  function handleEditorPaste(e) {
    if (editorMode !== 'visual') return
    e.preventDefault()
    const plain = e.clipboardData?.getData('text/plain') || ''
    if (!plain) return

    if (isSelectionInsideCodeBlock()) {
      document.execCommand('insertText', false, plain)
      syncMarkdownFromDom()
      return
    }

    // Jika teks tempelan mengandung sintaks Markdown terstruktur, render bersih ke WYSIWYG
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

    // 2. Klik Copy Code pada Blok Kode
    const copyBtn = target.closest('[data-action="copy-code"]')
    if (copyBtn) {
      const codeBlock = copyBtn.closest('.wysiwyg-code-block')
      const codeText = codeBlock?.querySelector('pre code')?.textContent || ''
      navigator.clipboard?.writeText(codeText)
      const prev = copyBtn.textContent
      copyBtn.textContent = 'Tersalin'
      setTimeout(() => {
        copyBtn.textContent = prev || 'Salin'
      }, 1300)
      return
    }

    // 3. Klik Hapus Blok Kode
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

    // 5. Klik Wikilink [[Target]] -> buka catatan tertaut
    const wikiEl = target.closest('.wysiwyg-wikilink')
    if (wikiEl) {
      e.preventDefault()
      const linkTarget = wikiEl.getAttribute('data-target') || wikiEl.textContent?.trim()
      if (linkTarget) {
        onOpenWikilink(linkTarget, frontmatter.tags?.[0] || null)
      }
      return
    }

    // 6. Klik tautan eksternal
    const anchor = target.closest('a[href]')
    if (anchor && (e.ctrlKey || e.metaKey || editorMode === 'read')) {
      e.preventDefault()
      const href = anchor.getAttribute('href')
      if (href) window.api?.workspace?.openExternalUrl?.(href)
    }
  }

  function handleEditorChange(e) {
    const target = e.target
    if (target instanceof HTMLSelectElement && target.classList.contains('wysiwyg-code-lang-select')) {
      const codeBlock = target.closest('.wysiwyg-code-block')
      if (codeBlock) {
        codeBlock.setAttribute('data-lang', target.value)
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
        onOpenWikilink(linkTarget, frontmatter.tags?.[0] || null)
      }
      return
    }

    const copyBtn = target.closest('[data-action="copy-code"]')
    if (copyBtn) {
      const codeBlock = copyBtn.closest('.wysiwyg-code-block')
      const codeText = codeBlock?.querySelector('pre code')?.textContent || ''
      navigator.clipboard?.writeText(codeText)
      copyBtn.textContent = 'Tersalin'
      setTimeout(() => {
        copyBtn.textContent = 'Salin'
      }, 1300)
      return
    }

    const anchor = target.closest('a[href]')
    if (anchor) {
      e.preventDefault()
      const href = anchor.getAttribute('href')
      if (href) window.api?.workspace?.openExternalUrl?.(href)
    }
  }

  function handleSourceKeydown(e) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault()
      persistNote(false)
    }
  }

  async function handleCopyFullMarkdown() {
    isMoreMenuOpen = false
    if (editorMode === 'visual' && editorEl) {
      markdownBody = editorDomToMarkdown(editorEl)
    }
    await navigator.clipboard?.writeText(buildFullMarkdown())
    onNotify('Markdown disalin', 'Seluruh isi catatan telah disalin ke papan klip.')
  }

  async function handleDeleteNote() {
    if (!note?.path || !workspacePath) return
    clearTimeout(autoSaveTimer)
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
    if (isDirty) {
      persistNote(false)
    }
  })
</script>

<div class="flex-1 h-full flex flex-col bg-[var(--bg-primary)] text-[var(--text-primary)] min-w-0 min-h-0 relative">
  <!-- 1. Top Formatting & Mode Toolbar -->
  <div class="h-10 px-3 border-b border-[var(--border-color)]/80 bg-[var(--bg-primary)] flex items-center justify-between gap-2 shrink-0 select-none">
    <!-- Left: Formatting Controls (WYSIWYG Visual Mode) -->
    <div class="flex items-center gap-0.5 overflow-x-auto min-w-0 py-1">
      {#if editorMode === 'visual'}
        <button
          type="button"
          onmousedown={(e) => e.preventDefault()}
          onclick={() => applyHeading(1)}
          title="Heading 1 (# )"
          class="p-1.5 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
        >
          <Heading1 class="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onmousedown={(e) => e.preventDefault()}
          onclick={() => applyHeading(2)}
          title="Heading 2 (## )"
          class="p-1.5 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
        >
          <Heading2 class="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onmousedown={(e) => e.preventDefault()}
          onclick={() => applyHeading(3)}
          title="Heading 3 (### )"
          class="p-1.5 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
        >
          <Heading3 class="w-3.5 h-3.5" />
        </button>

        <div class="w-[1px] h-4 bg-[var(--border-color)] mx-1 shrink-0"></div>

        <button
          type="button"
          onmousedown={(e) => e.preventDefault()}
          onclick={() => execFormat('bold')}
          title="Tebal (Ctrl+B)"
          class="p-1.5 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
        >
          <Bold class="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onmousedown={(e) => e.preventDefault()}
          onclick={() => execFormat('italic')}
          title="Miring (Ctrl+I)"
          class="p-1.5 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
        >
          <Italic class="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onmousedown={(e) => e.preventDefault()}
          onclick={() => execFormat('strikeThrough')}
          title="Coret (~~teks~~)"
          class="p-1.5 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
        >
          <Strikethrough class="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onmousedown={(e) => e.preventDefault()}
          onclick={toggleInlineCode}
          title="Kode Inline (Ctrl+E)"
          class="p-1.5 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
        >
          <Code class="w-3.5 h-3.5" />
        </button>

        <div class="w-[1px] h-4 bg-[var(--border-color)] mx-1 shrink-0"></div>

        <button
          type="button"
          onmousedown={(e) => e.preventDefault()}
          onclick={() => execFormat('insertUnorderedList')}
          title="Daftar Poin (- )"
          class="p-1.5 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
        >
          <List class="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onmousedown={(e) => e.preventDefault()}
          onclick={() => execFormat('insertOrderedList')}
          title="Daftar Bernomor (1. )"
          class="p-1.5 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
        >
          <ListOrdered class="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onmousedown={(e) => e.preventDefault()}
          onclick={() => insertTaskItem('')}
          title="Daftar Periksa (- [ ] )"
          class="p-1.5 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
        >
          <ListTodo class="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onmousedown={(e) => e.preventDefault()}
          onclick={() => execFormat('formatBlock', 'blockquote')}
          title="Kutipan (> )"
          class="p-1.5 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
        >
          <Quote class="w-3.5 h-3.5" />
        </button>

        <div class="w-[1px] h-4 bg-[var(--border-color)] mx-1 shrink-0"></div>

        <button
          type="button"
          onmousedown={(e) => e.preventDefault()}
          onclick={() => insertCodeBlock('plaintext', '')}
          title="Blok Kode (```)"
          class="p-1.5 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
        >
          <FileCode2 class="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onmousedown={(e) => e.preventDefault()}
          onclick={() => openMathEditor({ displayMode: true, targetEl: null })}
          title="Rumus Matematika LaTeX ($$)"
          class="p-1.5 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
        >
          <Sigma class="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onmousedown={(e) => e.preventDefault()}
          onclick={triggerWikilinkFromToolbar}
          title="Tautan Catatan ([[...]])"
          class="p-1.5 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
        >
          <Link2 class="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onmousedown={(e) => e.preventDefault()}
          onclick={insertTableBlock}
          title="Sisipkan Tabel"
          class="p-1.5 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
        >
          <Table class="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onmousedown={(e) => e.preventDefault()}
          onclick={insertHorizontalRule}
          title="Garis Pemisah (---)"
          class="p-1.5 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
        >
          <Minus class="w-3.5 h-3.5" />
        </button>

        <div class="w-[1px] h-4 bg-[var(--border-color)] mx-1 shrink-0"></div>

        <button
          type="button"
          onmousedown={(e) => e.preventDefault()}
          onclick={() => execFormat('undo')}
          title="Urungkan (Ctrl+Z)"
          class="p-1.5 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
        >
          <Undo2 class="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onmousedown={(e) => e.preventDefault()}
          onclick={() => execFormat('redo')}
          title="Ulangi (Ctrl+Y)"
          class="p-1.5 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
        >
          <Redo2 class="w-3.5 h-3.5" />
        </button>
      {:else if editorMode === 'source'}
        <span class="px-2 text-[11px] font-mono text-[var(--text-secondary)]">
          Mode Sumber Markdown
        </span>
      {:else}
        <span class="px-2 text-[11px] font-sans text-[var(--text-secondary)]">
          Mode Baca (Pratinjau)
        </span>
      {/if}
    </div>

    <!-- Right: Mode Switcher, Save & More Menu -->
    <div class="flex items-center gap-2 shrink-0">
      <!-- Segmented Mode Switcher -->
      <div class="inline-flex items-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] p-0.5 text-[11px] font-sans">
        <button
          type="button"
          onclick={() => switchMode('visual')}
          class="inline-flex items-center gap-1 px-2 py-1 rounded-md transition-colors {editorMode === 'visual'
            ? 'bg-[var(--bg-surface)] text-[var(--accent-blue)] font-medium shadow-sm'
            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}"
        >
          <FileText class="w-3 h-3" />
          <span>Visual</span>
        </button>
        <button
          type="button"
          onclick={() => switchMode('source')}
          class="inline-flex items-center gap-1 px-2 py-1 rounded-md transition-colors {editorMode === 'source'
            ? 'bg-[var(--bg-surface)] text-[var(--accent-blue)] font-medium shadow-sm'
            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}"
        >
          <Code2 class="w-3 h-3" />
          <span>Markdown</span>
        </button>
        <button
          type="button"
          onclick={() => switchMode('read')}
          class="inline-flex items-center gap-1 px-2 py-1 rounded-md transition-colors {editorMode === 'read'
            ? 'bg-[var(--bg-surface)] text-[var(--accent-blue)] font-medium shadow-sm'
            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}"
        >
          <Eye class="w-3 h-3" />
          <span>Baca</span>
        </button>
      </div>

      <!-- Save Button -->
      <button
        type="button"
        onclick={() => persistNote(false)}
        title="Simpan Catatan (Ctrl+S)"
        class="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-sans font-medium border transition-colors {isDirty
          ? 'border-[var(--accent-blue)]/50 bg-[var(--accent-blue)]/15 text-[var(--accent-blue)] hover:bg-[var(--accent-blue)]/25'
          : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'}"
      >
        {#if saveState === 'saving'}
          <Save class="w-3 h-3 animate-pulse" />
          <span>Menyimpan...</span>
        {:else if !isDirty}
          <Check class="w-3 h-3 text-[var(--accent-green)]" />
          <span>Tersimpan</span>
        {:else}
          <Save class="w-3 h-3" />
          <span>Simpan</span>
        {/if}
      </button>

      <!-- More Actions Popover -->
      <div class="relative">
        <button
          type="button"
          onclick={() => {
            isMoreMenuOpen = !isMoreMenuOpen
            isConfirmingDelete = false
          }}
          aria-label="Opsi Catatan"
          title="Opsi Catatan"
          class="p-1.5 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
        >
          <MoreHorizontal class="w-4 h-4" />
        </button>

        {#if isMoreMenuOpen}
          <!-- svelte-ignore a11y_click_events_have_key_events -->
          <!-- svelte-ignore a11y_no_static_element_interactions -->
          <div onclick={() => (isMoreMenuOpen = false)} class="fixed inset-0 z-30"></div>
          <div class="absolute right-0 top-full mt-1.5 w-56 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] py-1.5 shadow-2xl z-40">
            <button
              type="button"
              onclick={() => {
                isMoreMenuOpen = false
                persistNote(true)
              }}
              class="w-full px-3 py-1.5 text-left text-xs font-sans flex items-center gap-2 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
            >
              <FolderSync class="w-3.5 h-3.5 text-[var(--text-secondary)]" />
              <span>Samakan Nama File & Judul</span>
            </button>
            <button
              type="button"
              onclick={handleCopyFullMarkdown}
              class="w-full px-3 py-1.5 text-left text-xs font-sans flex items-center gap-2 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
            >
              <Copy class="w-3.5 h-3.5 text-[var(--text-secondary)]" />
              <span>Salin sebagai Markdown</span>
            </button>

            <div class="my-1 border-t border-[var(--border-color)]/70"></div>

            {#if !isConfirmingDelete}
              <button
                type="button"
                onclick={() => (isConfirmingDelete = true)}
                class="w-full px-3 py-1.5 text-left text-xs font-sans flex items-center gap-2 text-[var(--accent-red)] hover:bg-[var(--accent-red)]/10 transition-colors"
              >
                <Trash2 class="w-3.5 h-3.5" />
                <span>Hapus Catatan</span>
              </button>
            {:else}
              <div class="px-3 py-2 space-y-2">
                <p class="text-[11px] font-sans text-[var(--text-secondary)]">
                  Hapus permanen file catatan ini?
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
          </div>
        {/if}
      </div>
    </div>
  </div>

  <!-- 2. Main Scrollable Document Surface -->
  <div
    bind:this={editorScrollEl}
    use:mathHoverPreview={getCompactInlineMathHover()}
    class="flex-1 overflow-y-auto relative min-h-0"
  >
    <div class="max-w-[780px] mx-auto px-8 sm:px-12 pt-9 pb-28">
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
          placeholder="Judul Catatan..."
          aria-label="Judul Catatan"
          class="w-full bg-transparent text-3xl font-sans font-bold tracking-tight text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none leading-tight select-text"
        />
      {/if}

      <!-- Obsidian-Style Properties Metadata Block (Bukan YAML mentah) -->
      <div class="mt-4 mb-6 py-3 border-y border-[var(--border-color)]/50 space-y-2 select-none">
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

        <!-- Baris Penguasaan Materi -->
        <div class="flex items-center gap-4 text-xs">
          <div class="w-28 shrink-0 flex items-center gap-1.5 text-[var(--text-muted)] font-sans">
            <Sparkles class="w-3.5 h-3.5" />
            <span>Penguasaan</span>
          </div>

          <div class="flex items-center gap-2">
            {#if editorMode !== 'read'}
              <button
                type="button"
                onclick={cycleMastery}
                title="Klik untuk memperbarui tingkat penguasaan materi"
                class="px-2 py-0.5 rounded-md text-[11px] font-mono font-medium border transition-colors {getMasteryBadgeClass(
                  frontmatter.mastery || 'BELUM DIUJI'
                )}"
              >
                {frontmatter.mastery || 'BELUM DIUJI'}
              </button>
            {:else}
              <span
                class="px-2 py-0.5 rounded-md text-[11px] font-mono font-medium border {getMasteryBadgeClass(
                  frontmatter.mastery || 'BELUM DIUJI'
                )}"
              >
                {frontmatter.mastery || 'BELUM DIUJI'}
              </span>
            {/if}
          </div>
        </div>
      </div>

      <!-- 3. Editor Canvas: Visual WYSIWYG / Markdown Source / Read Preview -->
      {#if editorMode === 'visual'}
        <!-- svelte-ignore a11y_click_events_have_key_events -->
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div
          bind:this={editorEl}
          contenteditable="true"
          role="textbox"
          tabindex="0"
          aria-multiline="true"
          aria-label="Isi catatan"
          spellcheck="false"
          data-placeholder=""
          oninput={handleEditorInput}
          onkeydown={handleEditorKeydown}
          onpaste={handleEditorPaste}
          onclick={handleEditorClick}
          onchange={handleEditorChange}
          onmouseup={handleSelectionCheck}
          onkeyup={handleSelectionCheck}
          class="note-wysiwyg-prose min-h-[420px] relative {isCanvasEmpty ? 'is-empty' : ''}"
        ></div>
      {:else if editorMode === 'source'}
        <textarea
          bind:value={markdownBody}
          oninput={markDirtyAndScheduleSave}
          onkeydown={handleSourceKeydown}
          spellcheck="false"
          placeholder="Tulis isi catatan dalam format Markdown..."
          class="w-full min-h-[480px] bg-[var(--bg-secondary)]/55 border border-[var(--border-color)] rounded-xl p-4 font-mono text-[13.5px] leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)] resize-y select-text"
        ></textarea>
      {:else}
        <!-- svelte-ignore a11y_click_events_have_key_events -->
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div onclick={handleReadModeClick} class="note-wysiwyg-prose min-h-[420px]">
          {#if readHtml}
            {@html readHtml}
          {:else}
            <p class="text-[var(--text-muted)] italic">Catatan ini belum memiliki isi.</p>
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

        {#if !wikiMenu.query}
          <div class="px-2.5 pb-1.5">
            <input
              type="text"
              bind:value={wikiMenu.query}
              placeholder="Cari atau ketik judul catatan..."
              onkeydown={(e) => {
                if (e.key === 'Enter' && wikiMenu.query.trim()) {
                  e.preventDefault()
                  insertWikilinkNode(wikiMenu.query.trim())
                } else if (e.key === 'Escape') {
                  wikiMenu = { ...wikiMenu, visible: false }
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
              ? 'bg-[var(--accent-purple)]/15 text-[var(--accent-purple)]'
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
    <!-- Interactive KaTeX Formula Editor Popover                            -->
    <!-- =================================================================== -->
    {#if mathPopover.visible}
      <div
        style="top: {mathPopover.top}px; left: {mathPopover.left}px"
        class="absolute z-40 w-[360px] rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-3.5 shadow-2xl space-y-2.5 select-none"
      >
        <div class="flex items-center justify-between">
          <span class="text-xs font-sans font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
            <Sigma class="w-3.5 h-3.5 text-[var(--accent-blue)]" />
            <span>{mathPopover.displayMode ? 'Rumus Blok (LaTeX)' : 'Rumus Inline (LaTeX)'}</span>
          </span>
          <button
            type="button"
            onclick={() => (mathPopover = { ...mathPopover, visible: false })}
            class="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            <X class="w-3.5 h-3.5" />
          </button>
        </div>

        <textarea
          bind:value={mathPopover.latex}
          rows="2"
          placeholder="Contoh: T(n) = 2T(n/2) + O(n)"
          onkeydown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey || !mathPopover.displayMode)) {
              e.preventDefault()
              applyMathPopover()
            } else if (e.key === 'Escape') {
              mathPopover = { ...mathPopover, visible: false }
            }
          }}
          class="w-full px-2.5 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] font-mono text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)] select-text"
        ></textarea>

        <!-- Quick LaTeX Snippets -->
        <div class="flex flex-wrap gap-1">
          {#each MATH_SNIPPETS as snip (snip.label)}
            <button
              type="button"
              onclick={() => (mathPopover = { ...mathPopover, latex: mathPopover.latex ? `${mathPopover.latex} ${snip.code}` : snip.code })}
              class="px-1.5 py-0.5 rounded text-[10px] font-mono bg-[var(--bg-secondary)] border border-[var(--border-color)]/70 text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--accent-blue)]/50 transition-colors"
            >
              {snip.label}
            </button>
          {/each}
        </div>

        <!-- Live KaTeX Preview -->
        <div class="min-h-[42px] px-3 py-2 rounded-lg bg-[var(--bg-primary)]/80 border border-[var(--border-color)]/60 flex items-center justify-center overflow-x-auto">
          {@html renderKatexHtml(mathPopover.latex, mathPopover.displayMode)}
        </div>

        <div class="flex items-center justify-between pt-0.5">
          {#if mathPopover.targetEl}
            <button
              type="button"
              onclick={deleteMathTarget}
              class="text-xs font-sans text-[var(--accent-red)] hover:underline"
            >
              Hapus
            </button>
          {:else}
            <span class="text-[10px] font-mono text-[var(--text-muted)]">Ctrl+Enter terapkan</span>
          {/if}
          <div class="flex items-center gap-1.5">
            <button
              type="button"
              onclick={() => (mathPopover = { ...mathPopover, visible: false })}
              class="px-2.5 py-1 rounded-md text-xs font-sans text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
            >
              Batal
            </button>
            <button
              type="button"
              onclick={applyMathPopover}
              class="px-3 py-1 rounded-md text-xs font-sans font-medium bg-[var(--accent-blue)] text-[#21252B] hover:opacity-90"
            >
              Terapkan
            </button>
          </div>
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
          class="w-full px-2.5 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs font-mono text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)] select-text"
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
            class="px-3 py-1 rounded-md text-xs font-sans font-medium bg-[var(--accent-blue)] text-[#21252B] disabled:opacity-45"
          >
            Sisipkan
          </button>
        </div>
      </form>
    {/if}
  </div>

  <!-- 3. Subtle Bottom Status Bar (Obsidian / Zed Style) -->
  <footer class="h-7 px-3.5 border-t border-[var(--border-color)]/80 bg-[var(--bg-secondary)] flex items-center justify-between gap-4 text-[11px] text-[var(--text-secondary)] shrink-0 select-none">
    <div class="flex items-center gap-2.5 min-w-0">
      <span class="inline-flex items-center gap-1.5 shrink-0">
        <span
          class="w-1.5 h-1.5 rounded-full {saveState === 'saving'
            ? 'bg-[var(--accent-yellow)] animate-pulse'
            : saveState === 'error'
              ? 'bg-[var(--accent-red)]'
              : isDirty
                ? 'bg-[var(--accent-blue)]'
                : 'bg-[var(--accent-green)]'}"
        ></span>
        <span class="font-sans">
          {saveState === 'saving'
            ? 'Menyimpan...'
            : saveState === 'error'
              ? 'Gagal menyimpan'
              : isDirty
                ? 'Perubahan belum tersimpan'
                : 'Tersimpan'}
        </span>
      </span>
      <span class="text-[var(--border-color)]">·</span>
      <span class="font-mono text-[var(--text-muted)] truncate" title={note?.relativePath || note?.fileName}>
        {note?.relativePath || note?.fileName || ''}
      </span>
    </div>

    <div class="flex items-center gap-3 font-mono text-[10.5px] text-[var(--text-muted)] shrink-0">
      <span>{noteStats.words} kata</span>
      <span>{noteStats.chars} karakter</span>
      <span class="hidden sm:inline">~{noteStats.readingMinutes} mnt baca</span>
    </div>
  </footer>
</div>

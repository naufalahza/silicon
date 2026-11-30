<script>
  import { onMount, onDestroy } from 'svelte'
  import {
    EditorView,
    Decoration,
    ViewPlugin,
    keymap,
    lineNumbers,
    highlightActiveLine,
    highlightActiveLineGutter,
    drawSelection,
    placeholder as cmPlaceholder
  } from '@codemirror/view'
  import { EditorState, Compartment, RangeSetBuilder } from '@codemirror/state'
  import {
    HighlightStyle,
    syntaxHighlighting,
    bracketMatching,
    indentOnInput,
    indentUnit
  } from '@codemirror/language'
  import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
  import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete'
  import { tags as t } from '@lezer/highlight'
  import { python } from '@codemirror/lang-python'
  import { javascript } from '@codemirror/lang-javascript'
  import { cpp } from '@codemirror/lang-cpp'
  import { java } from '@codemirror/lang-java'
  import { rust } from '@codemirror/lang-rust'
  import { go } from '@codemirror/lang-go'

  let {
    value = '',
    language = 'Python',
    placeholder = '',
    readOnly = false,
    onChange = () => {},
    onRunShortcut = () => {},
    onSaveShortcut = () => {},
    onFormatShortcut = () => {}
  } = $props()

  let containerEl = $state(null)
  let view = null
  let isApplyingExternalValue = false

  const languageCompartment = new Compartment()
  const indentCompartment = new Compartment()
  const tabSizeCompartment = new Compartment()
  const readOnlyCompartment = new Compartment()
  const placeholderCompartment = new Compartment()
  const indentGuidesCompartment = new Compartment()

  function resolveLanguageExtension(langName) {
    const key = String(langName || '').trim().toLowerCase()
    if (key === 'python' || key === 'py' || key === 'python3') return python()
    if (key === 'typescript' || key === 'ts' || key === 'tsx') return javascript({ typescript: true })
    if (key === 'javascript' || key === 'js' || key === 'jsx') return javascript({ jsx: true })
    if (key === 'c++' || key === 'cpp' || key === 'c') return cpp()
    if (key === 'java') return java()
    if (key === 'rust' || key === 'rs') return rust()
    if (key === 'go' || key === 'golang') return go()
    return []
  }

  function resolveIndentSize(langName) {
    const key = String(langName || '').trim().toLowerCase()
    if (['python', 'py', 'python3', 'c', 'cpp', 'c++', 'java', 'rust', 'rs', 'go', 'golang'].includes(key)) {
      return 4
    }
    return 2
  }

  function resolveIndentStr(langName) {
    const key = String(langName || '').trim().toLowerCase()
    if (key === 'go' || key === 'golang') return '\t'
    return ' '.repeat(resolveIndentSize(langName))
  }

  /**
   * Mendeteksi lebar indentasi efektif dokumen (mis. 2 atau 4 spasi) agar garis pandu
   * sejajar presisi dengan kode yang sedang dibuka.
   */
  function detectDocumentIndentStep(doc, fallbackStep = 4) {
    const maxScan = Math.min(doc.lines, 140)
    let minSpaces = Infinity
    for (let ln = 1; ln <= maxScan; ln++) {
      const text = doc.line(ln).text
      if (!text.trim()) continue
      if (text.startsWith('\t')) return fallbackStep
      const m = text.match(/^( +)/)
      if (m && m[1].length >= 2 && m[1].length < minSpaces) {
        minSpaces = m[1].length
      }
    }
    if (minSpaces === 2 || minSpaces === 4) return minSpaces
    if (minSpaces < Infinity && minSpaces > 0) return Math.min(4, minSpaces)
    return fallbackStep
  }

  function countLeadingColumns(text, tabSize) {
    let cols = 0
    for (let i = 0; i < text.length; i++) {
      const ch = text[i]
      if (ch === ' ') cols += 1
      else if (ch === '\t') cols += tabSize - (cols % tabSize)
      else break
    }
    return cols
  }

  /**
   * Extension CodeMirror 6 untuk Vertical Indent Guides bergaya Zed IDE:
   * - Garis vertikal 1px halus dan menyambung penuh antar-baris (termasuk melewati baris kosong di dalam blok)
   * - Garis indentasi pada cakupan kursor aktif sedikit lebih terang
   * - Tanpa elemen DOM tambahan sehingga tidak mengganggu seleksi, kursor, atau copy-paste
   */
  function createIndentGuidesExtension(defaultStep = 4) {
    function buildDecorations(editorView) {
      const builder = new RangeSetBuilder()
      const doc = editorView.state.doc
      const tabSize = editorView.state.tabSize || defaultStep
      const step = detectDocumentIndentStep(doc, defaultStep)
      const headLineNum = doc.lineAt(editorView.state.selection.main.head).number

      // Kumpulkan baris dalam viewport (+ sedikit konteks atas/bawah untuk menjembatani baris kosong)
      const visibleLineNumbers = new Set()
      for (const { from, to } of editorView.visibleRanges) {
        let pos = from
        while (pos <= to) {
          const line = doc.lineAt(pos)
          visibleLineNumbers.add(line.number)
          pos = line.to + 1
        }
      }

      if (visibleLineNumbers.size === 0) return builder.finish()

      const sortedVisible = [...visibleLineNumbers].sort((a, b) => a - b)

      // Hitung level indentasi (dengan bridging untuk baris kosong di dalam blok terindentasi)
      const getRawLevel = (lineNum) => {
        if (lineNum < 1 || lineNum > doc.lines) return 0
        const txt = doc.line(lineNum).text
        if (!txt.trim()) return -1 // baris kosong
        return Math.floor(countLeadingColumns(txt, tabSize) / step)
      }

      const resolveLevel = (lineNum) => {
        const raw = getRawLevel(lineNum)
        if (raw >= 0) return raw
        let prev = 0
        for (let up = lineNum - 1; up >= Math.max(1, lineNum - 25); up--) {
          const lv = getRawLevel(up)
          if (lv >= 0) {
            prev = lv
            break
          }
        }
        let next = 0
        for (let down = lineNum + 1; down <= Math.min(doc.lines, lineNum + 25); down++) {
          const lv = getRawLevel(down)
          if (lv >= 0) {
            next = lv
            break
          }
        }
        return Math.min(prev, next)
      }

      // Cari level blok aktif berdasarkan posisi kursor
      const headLevel = resolveLevel(headLineNum)
      let activeScopeCol = -1
      let activeScopeStart = headLineNum
      let activeScopeEnd = headLineNum

      if (headLevel > 0) {
        activeScopeCol = headLevel - 1
        for (let up = headLineNum - 1; up >= 1; up--) {
          if (resolveLevel(up) >= headLevel) activeScopeStart = up
          else break
        }
        for (let down = headLineNum + 1; down <= doc.lines; down++) {
          if (resolveLevel(down) >= headLevel) activeScopeEnd = down
          else break
        }
      }

      for (const lineNum of sortedVisible) {
        const levels = resolveLevel(lineNum)
        if (levels <= 0) continue

        const line = doc.line(lineNum)
        const maxGuides = Math.min(levels, 12)
        const bgImages = []
        const bgPositions = []
        const bgSizes = []
        const isInActiveScope =
          activeScopeCol >= 0 && lineNum >= activeScopeStart && lineNum <= activeScopeEnd

        for (let k = 0; k < maxGuides; k++) {
          const isActiveGuide = isInActiveScope && k === activeScopeCol
          const guideColor = isActiveGuide
            ? 'var(--cm-indent-guide-active)'
            : 'var(--cm-indent-guide)'
          bgImages.push(`linear-gradient(to right, ${guideColor} 0, ${guideColor} 1px, transparent 1px)`)
          // 12px adalah padding-left .cm-line; offset -2px menyejajarkan garis tepat di bawah awal blok induk
          bgPositions.push(`calc(10px + ${k * step}ch) 0`)
          bgSizes.push('1px 100%')
        }

        const style = `background-image: ${bgImages.join(', ')}; background-position: ${bgPositions.join(', ')}; background-size: ${bgSizes.join(', ')}; background-repeat: no-repeat;`
        builder.add(line.from, line.from, Decoration.line({ attributes: { style } }))
      }

      return builder.finish()
    }

    return ViewPlugin.fromClass(
      class {
        constructor(editorView) {
          this.decorations = buildDecorations(editorView)
        }
        update(update) {
          if (update.docChanged || update.viewportChanged || update.selectionSet) {
            this.decorations = buildDecorations(update.view)
          }
        }
      },
      {
        decorations: (v) => v.decorations
      }
    )
  }

  // Skema warna sintaks Atom One yang tajam dan modern (bergaya Zed)
  const atomOneHighlightStyle = HighlightStyle.define([
    {
      tag: [
        t.keyword,
        t.controlKeyword,
        t.operatorKeyword,
        t.definitionKeyword,
        t.moduleKeyword
      ],
      color: 'var(--accent-purple)'
    },
    { tag: [t.string, t.special(t.string), t.character], color: 'var(--accent-green)' },
    {
      tag: [t.number, t.integer, t.float, t.bool, t.atom, t.null],
      color: 'color-mix(in srgb, var(--accent-yellow) 72%, var(--accent-red))'
    },
    {
      tag: [t.comment, t.lineComment, t.blockComment, t.docComment],
      color: 'var(--text-muted)',
      fontStyle: 'italic'
    },
    {
      tag: [
        t.function(t.variableName),
        t.function(t.propertyName),
        t.definition(t.function(t.variableName)),
        t.standard(t.variableName)
      ],
      color: 'var(--accent-blue)'
    },
    {
      tag: [
        t.typeName,
        t.className,
        t.namespace,
        t.definition(t.typeName),
        t.definition(t.className),
        t.self
      ],
      color: 'var(--accent-yellow)'
    },
    {
      tag: [t.definition(t.variableName), t.propertyName],
      color: 'var(--accent-red)'
    },
    { tag: [t.variableName], color: 'var(--text-primary)' },
    { tag: [t.operator, t.regexp, t.escape, t.special(t.brace)], color: 'var(--accent-cyan)' },
    { tag: [t.meta, t.processingInstruction, t.attributeName], color: 'var(--accent-cyan)' },
    { tag: [t.bracket, t.punctuation, t.separator], color: 'var(--text-secondary)' },
    { tag: t.invalid, color: 'var(--accent-red)', textDecoration: 'underline' }
  ])

  // Tema Zed-inspired: gutter menyatu mulus tanpa garis pemisah, nomor baris bersih tanpa kotak aktif
  const zedAtomOneTheme = EditorView.theme({
    '&': {
      height: '100%',
      width: '100%',
      backgroundColor: 'var(--bg-primary)',
      color: 'var(--text-primary)',
      fontSize: '13.5px',
      fontFamily: 'var(--font-mono)',
      '--cm-indent-guide': 'color-mix(in srgb, var(--text-muted) 28%, transparent)',
      '--cm-indent-guide-active': 'color-mix(in srgb, var(--text-muted) 58%, transparent)'
    },
    '&.cm-focused': {
      outline: 'none'
    },
    '.cm-scroller': {
      overflow: 'auto',
      fontFamily: 'var(--font-mono)',
      lineHeight: '1.68'
    },
    '.cm-content': {
      padding: '14px 0 28px 0',
      caretColor: 'var(--accent-blue)',
      fontFamily: 'var(--font-mono)'
    },
    '.cm-line': {
      padding: '0 20px 0 12px'
    },
    '.cm-cursor, .cm-dropCursor': {
      borderLeftColor: 'var(--accent-blue)',
      borderLeftWidth: '2px'
    },
    '.cm-gutters': {
      backgroundColor: 'transparent',
      color: 'color-mix(in srgb, var(--text-muted) 80%, transparent)',
      borderRight: 'none',
      minWidth: '50px',
      paddingLeft: '8px',
      userSelect: 'none'
    },
    '.cm-lineNumbers .cm-gutterElement': {
      padding: '0 18px 0 8px',
      fontSize: '12.5px',
      textAlign: 'right',
      minWidth: '34px'
    },
    '.cm-activeLine': {
      backgroundColor: 'color-mix(in srgb, var(--text-primary) 2.5%, transparent)'
    },
    '.cm-activeLineGutter': {
      backgroundColor: 'transparent',
      color: 'var(--text-primary)',
      fontWeight: '500'
    },
    '.cm-selectionBackground, &.cm-focused .cm-selectionBackground, ::selection': {
      backgroundColor: 'color-mix(in srgb, var(--accent-blue) 26%, transparent)'
    },
    '&.cm-focused .cm-matchingBracket': {
      backgroundColor: 'color-mix(in srgb, var(--accent-cyan) 20%, transparent)',
      outline: '1px solid color-mix(in srgb, var(--accent-cyan) 45%, transparent)',
      borderRadius: '2px'
    },
    '.cm-placeholder': {
      color: 'var(--text-muted)'
    }
  })

  export function focus() {
    view?.focus()
  }

  onMount(() => {
    if (!containerEl) return

    const shortcutsKeymap = keymap.of([
      {
        key: 'Mod-Enter',
        run: () => {
          onRunShortcut()
          return true
        }
      },
      {
        key: 'Mod-s',
        run: () => {
          onSaveShortcut()
          return true
        }
      },
      {
        key: 'Shift-Alt-f',
        run: () => {
          onFormatShortcut()
          return true
        }
      }
    ])

    const indentSize = resolveIndentSize(language)

    const state = EditorState.create({
      doc: String(value ?? ''),
      extensions: [
        lineNumbers(),
        highlightActiveLineGutter(),
        highlightActiveLine(),
        history(),
        drawSelection(),
        bracketMatching(),
        closeBrackets(),
        indentOnInput(),
        syntaxHighlighting(atomOneHighlightStyle),
        zedAtomOneTheme,
        shortcutsKeymap,
        keymap.of([indentWithTab, ...closeBracketsKeymap, ...defaultKeymap, ...historyKeymap]),
        languageCompartment.of(resolveLanguageExtension(language)),
        indentCompartment.of(indentUnit.of(resolveIndentStr(language))),
        tabSizeCompartment.of(EditorState.tabSize.of(indentSize)),
        indentGuidesCompartment.of(createIndentGuidesExtension(indentSize)),
        readOnlyCompartment.of([
          EditorState.readOnly.of(Boolean(readOnly)),
          EditorView.editable.of(!readOnly)
        ]),
        placeholderCompartment.of(placeholder ? cmPlaceholder(placeholder) : []),
        EditorView.updateListener.of((update) => {
          if (update.docChanged && !isApplyingExternalValue) {
            onChange(update.state.doc.toString())
          }
        })
      ]
    })

    view = new EditorView({
      state,
      parent: containerEl
    })
  })

  $effect(() => {
    const nextDoc = String(value ?? '')
    if (!view) return
    const currentDoc = view.state.doc.toString()
    if (nextDoc !== currentDoc) {
      isApplyingExternalValue = true
      try {
        view.dispatch({
          changes: { from: 0, to: currentDoc.length, insert: nextDoc }
        })
      } finally {
        isApplyingExternalValue = false
      }
    }
  })

  $effect(() => {
    const lang = language
    if (!view) return
    const indentSize = resolveIndentSize(lang)
    view.dispatch({
      effects: [
        languageCompartment.reconfigure(resolveLanguageExtension(lang)),
        indentCompartment.reconfigure(indentUnit.of(resolveIndentStr(lang))),
        tabSizeCompartment.reconfigure(EditorState.tabSize.of(indentSize)),
        indentGuidesCompartment.reconfigure(createIndentGuidesExtension(indentSize))
      ]
    })
  })

  $effect(() => {
    const ro = Boolean(readOnly)
    if (!view) return
    view.dispatch({
      effects: readOnlyCompartment.reconfigure([
        EditorState.readOnly.of(ro),
        EditorView.editable.of(!ro)
      ])
    })
  })

  $effect(() => {
    const ph = placeholder
    if (!view) return
    view.dispatch({
      effects: placeholderCompartment.reconfigure(ph ? cmPlaceholder(ph) : [])
    })
  })

  onDestroy(() => {
    if (view) {
      view.destroy()
      view = null
    }
  })
</script>

<div
  bind:this={containerEl}
  class="codemirror-host w-full h-full overflow-hidden select-text"
  data-language={language}
  data-readonly={readOnly ? 'true' : 'false'}
></div>

<style>
  .codemirror-host :global(.cm-editor) {
    height: 100%;
  }
  .codemirror-host[data-readonly='true'] :global(.cm-activeLine) {
    background-color: transparent;
  }
</style>

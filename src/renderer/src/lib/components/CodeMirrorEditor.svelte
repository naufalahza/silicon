<script>
  import { onMount, onDestroy } from 'svelte'
  import {
    EditorView,
    keymap,
    lineNumbers,
    highlightActiveLine,
    highlightActiveLineGutter,
    drawSelection,
    placeholder as cmPlaceholder
  } from '@codemirror/view'
  import { EditorState, Compartment } from '@codemirror/state'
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
  const readOnlyCompartment = new Compartment()
  const placeholderCompartment = new Compartment()

  const atomOneHighlightStyle = HighlightStyle.define([
    { tag: [t.keyword, t.controlKeyword, t.operatorKeyword, t.definitionKeyword, t.moduleKeyword], color: 'var(--accent-purple)' },
    { tag: [t.string, t.special(t.string), t.character], color: 'var(--accent-green)' },
    { tag: [t.number, t.integer, t.float, t.bool, t.atom], color: 'var(--accent-yellow)' },
    { tag: [t.comment, t.lineComment, t.blockComment, t.docComment], color: 'var(--text-muted)', fontStyle: 'italic' },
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
    { tag: [t.variableName, t.propertyName], color: 'var(--text-primary)' },
    { tag: [t.definition(t.variableName)], color: 'var(--accent-red)' },
    { tag: [t.operator, t.regexp, t.escape, t.special(t.brace)], color: 'var(--accent-cyan)' },
    { tag: [t.meta, t.processingInstruction, t.attributeName], color: 'var(--accent-cyan)' },
    { tag: [t.bracket, t.punctuation, t.separator], color: 'var(--text-secondary)' },
    { tag: t.invalid, color: 'var(--accent-red)', textDecoration: 'underline' }
  ])

  const atomOneTheme = EditorView.theme({
    '&': {
      height: '100%',
      width: '100%',
      backgroundColor: 'var(--bg-primary)',
      color: 'var(--text-primary)',
      fontSize: '13px',
      fontFamily: 'var(--font-mono)'
    },
    '&.cm-focused': {
      outline: 'none'
    },
    '.cm-scroller': {
      overflow: 'auto',
      fontFamily: 'var(--font-mono)',
      lineHeight: '1.6'
    },
    '.cm-content': {
      padding: '12px 0',
      caretColor: 'var(--accent-blue)',
      fontFamily: 'var(--font-mono)'
    },
    '.cm-line': {
      padding: '0 16px'
    },
    '.cm-cursor, .cm-dropCursor': {
      borderLeftColor: 'var(--accent-blue)',
      borderLeftWidth: '2px'
    },
    '.cm-gutters': {
      backgroundColor: 'color-mix(in srgb, var(--bg-secondary) 55%, var(--bg-primary))',
      color: 'var(--text-muted)',
      borderRight: '1px solid var(--border-subtle)',
      minWidth: '48px',
      userSelect: 'none'
    },
    '.cm-lineNumbers .cm-gutterElement': {
      padding: '0 10px 0 8px',
      fontSize: '12.5px'
    },
    '.cm-activeLine': {
      backgroundColor: 'color-mix(in srgb, var(--bg-hover) 45%, transparent)'
    },
    '.cm-activeLineGutter': {
      backgroundColor: 'color-mix(in srgb, var(--bg-hover) 65%, transparent)',
      color: 'var(--text-primary)'
    },
    '.cm-selectionBackground, &.cm-focused .cm-selectionBackground, ::selection': {
      backgroundColor: 'color-mix(in srgb, var(--accent-blue) 26%, transparent)'
    },
    '&.cm-focused .cm-matchingBracket': {
      backgroundColor: 'color-mix(in srgb, var(--accent-cyan) 22%, transparent)',
      outline: '1px solid color-mix(in srgb, var(--accent-cyan) 50%, transparent)'
    },
    '.cm-placeholder': {
      color: 'var(--text-muted)'
    }
  })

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

  function resolveIndentStr(langName) {
    const key = String(langName || '').trim().toLowerCase()
    if (key === 'go' || key === 'golang') return '\t'
    if (['python', 'py', 'python3', 'c', 'cpp', 'c++', 'java', 'rust', 'rs'].includes(key)) {
      return '    '
    }
    return '  '
  }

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
        atomOneTheme,
        shortcutsKeymap,
        keymap.of([indentWithTab, ...closeBracketsKeymap, ...defaultKeymap, ...historyKeymap]),
        languageCompartment.of(resolveLanguageExtension(language)),
        indentCompartment.of(indentUnit.of(resolveIndentStr(language))),
        readOnlyCompartment.of(EditorState.readOnly.of(Boolean(readOnly))),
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
    view.dispatch({
      effects: [
        languageCompartment.reconfigure(resolveLanguageExtension(lang)),
        indentCompartment.reconfigure(indentUnit.of(resolveIndentStr(lang)))
      ]
    })
  })

  $effect(() => {
    const ro = Boolean(readOnly)
    if (!view) return
    view.dispatch({
      effects: readOnlyCompartment.reconfigure(EditorState.readOnly.of(ro))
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
></div>

<style>
  .codemirror-host :global(.cm-editor) {
    height: 100%;
  }
</style>

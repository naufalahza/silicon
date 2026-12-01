<script>
  import { onMount } from 'svelte'
  import * as monaco from 'monaco-editor'
  import editorWorker from 'monaco-editor/editor/editor.worker.js?worker'
  import tsWorker from 'monaco-editor/languages/features/typescript/ts.worker.js?worker'
  import jsonWorker from 'monaco-editor/languages/features/json/json.worker.js?worker'
  import cssWorker from 'monaco-editor/languages/features/css/css.worker.js?worker'
  import htmlWorker from 'monaco-editor/languages/features/html/html.worker.js?worker'

  let {
    value = '',
    language = 'Python',
    placeholder = '// Tulis kode di sini...',
    readOnly = false,
    editorSettings = null,
    onChange = () => {},
    onRunShortcut = () => {},
    onSaveShortcut = () => {},
    onFormatShortcut = () => {}
  } = $props()

  let containerEl = $state(null)
  let editor = null
  let isDarkTheme = $state(true)
  let suppressChangeEvent = false
  let hasContent = $derived(String(value || '').length > 0)

  function ensureMonacoConfigured() {
    if (typeof window === 'undefined') return
    if (!window.__monacoEnvironmentReady) {
      self.MonacoEnvironment = {
        getWorker(_moduleId, label) {
          if (label === 'json') return new jsonWorker()
          if (label === 'css' || label === 'scss' || label === 'less') return new cssWorker()
          if (label === 'html' || label === 'handlebars' || label === 'razor') return new htmlWorker()
          if (label === 'typescript' || label === 'javascript') return new tsWorker()
          return new editorWorker()
        }
      }
      window.__monacoEnvironmentReady = true
    }

    if (!window.__monacoAtomThemesRegistered) {
      monaco.editor.defineTheme('atom-one-dark', {
        base: 'vs-dark',
        inherit: true,
        rules: [
          { token: '', foreground: 'ABB2BF', background: '282C34' },
          { token: 'comment', foreground: '5C6370', fontStyle: 'italic' },
          { token: 'keyword', foreground: 'C678DD' },
          { token: 'keyword.operator', foreground: '56B6C2' },
          { token: 'operator', foreground: '56B6C2' },
          { token: 'string', foreground: '98C379' },
          { token: 'string.escape', foreground: '56B6C2' },
          { token: 'regexp', foreground: '98C379' },
          { token: 'number', foreground: 'D19A66' },
          { token: 'constant', foreground: 'D19A66' },
          { token: 'type', foreground: 'E5C07B' },
          { token: 'type.identifier', foreground: 'E5C07B' },
          { token: 'class', foreground: 'E5C07B' },
          { token: 'function', foreground: '61AFEF' },
          { token: 'identifier', foreground: 'ABB2BF' },
          { token: 'variable', foreground: 'E06C75' },
          { token: 'variable.predefined', foreground: 'E5C07B' },
          { token: 'tag', foreground: 'E06C75' },
          { token: 'attribute.name', foreground: 'D19A66' },
          { token: 'attribute.value', foreground: '98C379' },
          { token: 'delimiter', foreground: 'ABB2BF' }
        ],
        colors: {
          'editor.background': '#282C34',
          'editor.foreground': '#ABB2BF',
          'editor.lineHighlightBackground': '#2C313C',
          'editor.lineHighlightBorder': '#00000000',
          'editor.selectionBackground': '#3E4451',
          'editor.inactiveSelectionBackground': '#323842',
          'editor.wordHighlightBackground': '#3E445180',
          'editor.wordHighlightStrongBackground': '#61AFEF33',
          'editorLineNumber.foreground': '#5C6370',
          'editorLineNumber.activeForeground': '#ABB2BF',
          'editorGutter.background': '#282C34',
          'editorCursor.foreground': '#61AFEF',
          'editorIndentGuide.background1': '#3E445166',
          'editorIndentGuide.activeBackground1': '#5C6370',
          'editorBracketMatch.background': '#61AFEF22',
          'editorBracketMatch.border': '#61AFEF88',
          'editorWidget.background': '#21252B',
          'editorWidget.border': '#3E4451',
          'editorSuggestWidget.background': '#21252B',
          'editorSuggestWidget.border': '#3E4451',
          'editorSuggestWidget.selectedBackground': '#323842',
          'scrollbarSlider.background': '#4B526355',
          'scrollbarSlider.hoverBackground': '#5C637088',
          'scrollbarSlider.activeBackground': '#61AFEF66'
        }
      })

      monaco.editor.defineTheme('atom-one-light', {
        base: 'vs',
        inherit: true,
        rules: [
          { token: '', foreground: '383A42', background: 'FAFAFA' },
          { token: 'comment', foreground: 'A0A1A7', fontStyle: 'italic' },
          { token: 'keyword', foreground: 'A626A4' },
          { token: 'keyword.operator', foreground: '0184BC' },
          { token: 'operator', foreground: '0184BC' },
          { token: 'string', foreground: '50A14F' },
          { token: 'string.escape', foreground: '0184BC' },
          { token: 'regexp', foreground: '50A14F' },
          { token: 'number', foreground: '986801' },
          { token: 'constant', foreground: '986801' },
          { token: 'type', foreground: 'C18401' },
          { token: 'type.identifier', foreground: 'C18401' },
          { token: 'class', foreground: 'C18401' },
          { token: 'function', foreground: '4078F2' },
          { token: 'identifier', foreground: '383A42' },
          { token: 'variable', foreground: 'E45649' },
          { token: 'variable.predefined', foreground: 'C18401' },
          { token: 'tag', foreground: 'E45649' },
          { token: 'attribute.name', foreground: '986801' },
          { token: 'attribute.value', foreground: '50A14F' },
          { token: 'delimiter', foreground: '383A42' }
        ],
        colors: {
          'editor.background': '#FAFAFA',
          'editor.foreground': '#383A42',
          'editor.lineHighlightBackground': '#F0F0F1',
          'editor.lineHighlightBorder': '#00000000',
          'editor.selectionBackground': '#E5E5E6',
          'editor.inactiveSelectionBackground': '#EAEAEB',
          'editor.wordHighlightBackground': '#E5E5E699',
          'editor.wordHighlightStrongBackground': '#4078F228',
          'editorLineNumber.foreground': '#A0A1A7',
          'editorLineNumber.activeForeground': '#383A42',
          'editorGutter.background': '#FAFAFA',
          'editorCursor.foreground': '#4078F2',
          'editorIndentGuide.background1': '#D3D4D588',
          'editorIndentGuide.activeBackground1': '#A0A1A7',
          'editorBracketMatch.background': '#4078F222',
          'editorBracketMatch.border': '#4078F288',
          'editorWidget.background': '#EAEAEB',
          'editorWidget.border': '#D3D4D5',
          'editorSuggestWidget.background': '#EAEAEB',
          'editorSuggestWidget.border': '#D3D4D5',
          'editorSuggestWidget.selectedBackground': '#DBDBDC',
          'scrollbarSlider.background': '#A0A1A744',
          'scrollbarSlider.hoverBackground': '#696C7777',
          'scrollbarSlider.activeBackground': '#4078F255'
        }
      })

      window.__monacoAtomThemesRegistered = true
    }
  }

  function resolveMonacoLanguage(lang) {
    const normalized = String(lang || '').trim().toLowerCase()
    if (normalized === 'python' || normalized === 'py') return 'python'
    if (normalized === 'javascript' || normalized === 'js') return 'javascript'
    if (normalized === 'typescript' || normalized === 'ts') return 'typescript'
    if (normalized === 'c++' || normalized === 'cpp' || normalized === 'cplusplus') return 'cpp'
    if (normalized === 'c') return 'c'
    if (normalized === 'go' || normalized === 'golang') return 'go'
    if (normalized === 'java') return 'java'
    if (normalized === 'rust' || normalized === 'rs') return 'rust'
    if (normalized === 'json') return 'json'
    if (normalized === 'html') return 'html'
    if (normalized === 'css') return 'css'
    return 'plaintext'
  }

  function readMonoFontFamily() {
    if (typeof window === 'undefined') {
      return "'Cascadia Code', Consolas, monospace"
    }
    const raw = getComputedStyle(document.documentElement).getPropertyValue('--font-mono').trim()
    return raw || "'Cascadia Code', Consolas, monospace"
  }

  function resolveEditorOptions(rawSettings, lang, isReadOnly) {
    const cfg = rawSettings && typeof rawSettings === 'object' ? rawSettings : {}
    const parsedFontSize = Math.min(24, Math.max(11, Math.round(Number(cfg.fontSize) || 14)))
    const parsedTabSize = cfg.tabSize === 2 || Number(cfg.tabSize) === 2 ? 2 : 4
    const wordWrap = cfg.wordWrap === 'on' ? 'on' : 'off'
    const lineNumbers = ['on', 'off', 'relative'].includes(cfg.lineNumbers) ? cfg.lineNumbers : 'on'
    const autoClosingBrackets = ['always', 'languageDefined', 'never'].includes(cfg.autoClosingBrackets)
      ? cfg.autoClosingBrackets
      : 'always'
    const renderWhitespace = ['none', 'selection', 'all'].includes(cfg.renderWhitespace)
      ? cfg.renderWhitespace
      : 'selection'

    return {
      readOnly: Boolean(isReadOnly),
      fontFamily: readMonoFontFamily(),
      fontSize: parsedFontSize,
      lineHeight: Math.round(parsedFontSize * 1.6),
      fontLigatures: cfg.fontLigatures !== false,
      tabSize: parsedTabSize,
      insertSpaces: true,
      wordWrap,
      minimap: { enabled: Boolean(cfg.minimap) },
      lineNumbers,
      bracketPairColorization: { enabled: cfg.bracketPairColorization !== false },
      autoClosingBrackets,
      renderWhitespace,
      smoothScrolling: cfg.smoothScrolling !== false,
      scrollBeyondLastLine: false,
      automaticLayout: true,
      renderLineHighlight: 'line',
      cursorBlinking: 'smooth',
      cursorSmoothCaretAnimation: cfg.cursorSmoothCaretAnimation === true ? 'on' : 'off',
      padding: { top: 12, bottom: 12 },
      overviewRulerBorder: false,
      hideCursorInOverviewRuler: true,
      guides: { indentation: true, bracketPairs: cfg.bracketPairColorization !== false }
    }
  }

  function syncThemeFromDocument() {
    if (typeof document === 'undefined') return
    isDarkTheme = document.documentElement.classList.contains('dark')
    if (editor) {
      monaco.editor.setTheme(isDarkTheme ? 'atom-one-dark' : 'atom-one-light')
      editor.updateOptions({ fontFamily: readMonoFontFamily() })
    }
  }

  onMount(() => {
    ensureMonacoConfigured()
    isDarkTheme = typeof document !== 'undefined' ? document.documentElement.classList.contains('dark') : true

    const initialLang = resolveMonacoLanguage(language)
    const model = monaco.editor.createModel(String(value ?? ''), initialLang)

    editor = monaco.editor.create(containerEl, {
      model,
      theme: isDarkTheme ? 'atom-one-dark' : 'atom-one-light',
      ...resolveEditorOptions(editorSettings, language, readOnly)
    })

    const changeSub = editor.onDidChangeModelContent(() => {
      if (suppressChangeEvent || !editor) return
      onChange(editor.getValue())
    })

    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => {
      onRunShortcut()
    })
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
      onSaveShortcut()
    })
    editor.addCommand(monaco.KeyMod.Shift | monaco.KeyMod.Alt | monaco.KeyCode.KeyF, () => {
      onFormatShortcut()
    })

    const themeObserver = new MutationObserver(() => {
      syncThemeFromDocument()
    })
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'style']
    })

    const resizeObserver = new ResizeObserver(() => {
      editor?.layout()
    })
    resizeObserver.observe(containerEl)

    return () => {
      resizeObserver.disconnect()
      themeObserver.disconnect()
      changeSub.dispose()
      const attachedModel = editor?.getModel()
      editor?.dispose()
      attachedModel?.dispose()
      editor = null
    }
  })

  // Sinkronisasi perubahan nilai teks eksternal (misal ganti soal, ganti bahasa, reset, atau rapikan kode)
  $effect(() => {
    const incoming = String(value ?? '')
    if (!editor) return
    const current = editor.getValue()
    if (incoming !== current) {
      const prevSelection = editor.getSelection()
      suppressChangeEvent = true
      editor.setValue(incoming)
      if (prevSelection) {
        const model = editor.getModel()
        if (model) {
          const lineCount = model.getLineCount()
          const clampedLine = Math.min(prevSelection.positionLineNumber, lineCount)
          const clampedCol = Math.min(prevSelection.positionColumn, model.getLineMaxColumn(clampedLine))
          editor.setPosition({ lineNumber: clampedLine, column: clampedCol })
        }
      }
      suppressChangeEvent = false
    }
  })

  // Sinkronisasi perubahan bahasa
  $effect(() => {
    const targetLang = resolveMonacoLanguage(language)
    if (!editor) return
    const model = editor.getModel()
    if (model && model.getLanguageId() !== targetLang) {
      monaco.editor.setModelLanguage(model, targetLang)
    }
  })

  // Sinkronisasi konfigurasi editor & readOnly secara live
  $effect(() => {
    const nextOptions = resolveEditorOptions(editorSettings, language, readOnly)
    if (!editor) return
    editor.updateOptions(nextOptions)
  })
</script>

<div class="monaco-host relative w-full h-full overflow-hidden bg-[var(--bg-primary)]">
  <div bind:this={containerEl} class="w-full h-full"></div>
  {#if !hasContent && placeholder}
    <div
      class="pointer-events-none absolute top-[12px] left-[66px] text-[13px] font-mono text-[var(--text-muted)]/75 select-none"
      aria-hidden="true"
    >
      {placeholder}
    </div>
  {/if}
</div>

<style>
  .monaco-host :global(.monaco-editor),
  .monaco-host :global(.monaco-editor-background),
  .monaco-host :global(.monaco-editor .margin) {
    background-color: var(--bg-primary) !important;
  }
</style>

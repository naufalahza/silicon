import {
  SlidersHorizontal,
  Palette,
  Sparkles,
  Plug,
  Layers,
  Code2,
  FileText,
  Keyboard,
  Terminal
} from 'lucide-svelte'
import { HOTKEY_ACTIONS, DEFAULT_HOTKEYS, resolveHotkeyMap } from '../../hotkeys.js'

export const NAV_TABS = [
  { id: 'general', label: 'Umum', icon: SlidersHorizontal, subtitle: 'Umum & Workspace' },
  { id: 'appearance', label: 'Tampilan', icon: Palette, subtitle: 'Tema & Tipografi' },
  { id: 'editor', label: 'Editor', icon: FileText, subtitle: 'Penyimpanan & Penulisan' },
  { id: 'code-editor', label: 'Editor Kode', icon: Code2, subtitle: 'Editor Latihan Coding' },
  { id: 'cli-tools', label: 'Bahasa & CLI', icon: Terminal, subtitle: 'Compiler, Runtime & Tool CLI' },
  { id: 'hotkeys', label: 'Pintasan', icon: Keyboard, subtitle: 'Pintasan Keyboard Aplikasi' },
  {
    id: 'ai',
    label: 'AI',
    icon: Sparkles,
    subtitle: 'Posisi & Tampilan Chat AI',
    children: [
      { id: 'external-agents', label: 'Agen ACP', icon: Plug, subtitle: 'Agen ACP Terinstal & Auth' },
      { id: 'skills', label: 'Skills', icon: Layers, subtitle: 'Pedoman & Skill Asisten AI' }
    ]
  }
]

export const ALLOWED_TABS = NAV_TABS.flatMap((t) => [
  t.id,
  ...(t.children ? t.children.map((c) => c.id) : [])
])

export function getHeaderBreadcrumbs(tabId) {
  for (const tab of NAV_TABS) {
    if (tab.id === tabId) return [tab.label]
    if (tab.children) {
      const child = tab.children.find((c) => c.id === tabId)
      if (child) return [tab.label, child.label]
    }
  }
  return ['Setelan']
}

export const THEME_OPTIONS = [
  { id: 'atom-one-dark', label: 'Atom One Dark' },
  { id: 'atom-one-light', label: 'Atom One Light' }
]

export const FILE_SAVE_MODE_OPTIONS = [
  {
    id: 'onChange',
    label: 'Tiap ada perubahan',
    description: 'Menyimpan perubahan catatan secara otomatis sesaat setelah selesai mengetik.'
  },
  {
    id: 'onBlur',
    label: 'Di luar fokus',
    description: 'Menyimpan perubahan saat kursor keluar dari area editor atau saat berpindah tab.'
  },
  {
    id: 'manual',
    label: 'Manual dengan keybind',
    description: 'Menyimpan hanya saat Anda menekan Ctrl+S atau mengklik tombol Simpan.'
  }
]

export const ROADMAP_EDGE_MODE_OPTIONS = [
  {
    id: 'initial',
    label: 'Initial Node (Prasyarat)',
    description: 'Hanya memperlihatkan panah masuk dari node yang menjadi prasyarat.'
  },
  {
    id: 'terminal',
    label: 'Terminal Node (Lanjutan)',
    description: 'Hanya memperlihatkan panah keluar menuju node yang membutuhkan topik ini.'
  },
  {
    id: 'both',
    label: 'Keduanya (Initial & Terminal)',
    description: 'Memperlihatkan seluruh panah prasyarat dan lanjutan yang bertetangga.'
  }
]

export const INLINE_TOKEN_COLOR_SWATCHES = [
  { label: 'Biru', hex: '#61AFEF' },
  { label: 'Ungu', hex: '#C678DD' },
  { label: 'Cyan', hex: '#56B6C2' },
  { label: 'Hijau', hex: '#98C379' },
  { label: 'Kuning', hex: '#E5C07B' },
  { label: 'Oranye', hex: '#D19A66' },
  { label: 'Merah', hex: '#E06C75' }
]

export function createDefaultSettings() {
  return {
    general: {
      autoSaveNotes: true,
      fileSaveMode: 'onChange',
      confirmBeforeDelete: true,
      defaultWorkspaceView: 'graph',
      language: 'id'
    },
    appearance: {
      theme: 'atom-one-dark',
      fontSans: 'Segoe UI',
      fontMono: 'Consolas',
      fontSize: 14,
      compactInlineMathHover: true,
      showCodeBlockLineNumbers: false,
      roadmapHoverEdgeMode: 'both',
      practiceNavigatorPosition: 'left',
      mentionColor: '',
      skillColor: ''
    },
    editor: {
      fontSize: 14,
      tabSize: 4,
      wordWrap: 'off',
      minimap: false,
      lineNumbers: 'on',
      bracketPairColorization: true,
      autoClosingBrackets: 'always',
      renderWhitespace: 'selection',
      smoothScrolling: true,
      fontLigatures: true,
      cursorSmoothCaretAnimation: false
    },
    hotkeys: { ...DEFAULT_HOTKEYS },
    cliTools: {
      overrides: {},
      customTools: []
    },
    ai: {
      chatButtonPosition: 'right',
      threadButtonPosition: 'right',
      openChatByDefault: false,
      openThreadByDefault: false,
      acp: {
        registryUrl: 'https://cdn.agentclientprotocol.com/registry/v1/latest/registry.json',
        activeAgentId: null
      }
    }
  }
}

export function isValidHexColor(val) {
  return /^#[0-9a-fA-F]{6}$/.test(String(val || '').trim())
}

export function applyVisualSettings(nextAppearance) {
  if (typeof document === 'undefined' || !nextAppearance) return
  const isDark = nextAppearance.theme !== 'atom-one-light'
  document.documentElement.classList.toggle('dark', isDark)
  const defaultMention = isDark ? '#61AFEF' : '#4078F2'
  const defaultSkill = isDark ? '#C678DD' : '#A626A4'
  document.documentElement.style.setProperty(
    '--inline-mention-color',
    isValidHexColor(nextAppearance.mentionColor) ? nextAppearance.mentionColor.trim() : defaultMention
  )
  document.documentElement.style.setProperty(
    '--inline-skill-color',
    isValidHexColor(nextAppearance.skillColor) ? nextAppearance.skillColor.trim() : defaultSkill
  )
  const safeFontSans =
    String(nextAppearance.fontSans || 'Segoe UI')
      .replace(/['";\\]/g, '')
      .trim() || 'Segoe UI'
  const safeFontMono =
    String(nextAppearance.fontMono || 'Consolas')
      .replace(/['";\\]/g, '')
      .trim() || 'Consolas'
  document.documentElement.style.setProperty(
    '--font-sans',
    `'${safeFontSans}', 'Segoe UI', 'Roboto', system-ui, -apple-system, sans-serif`
  )
  document.documentElement.style.setProperty(
    '--font-mono',
    `'${safeFontMono}', 'Consolas', 'Roboto Mono', monospace`
  )
  document.documentElement.style.setProperty(
    '--ui-font-size',
    `${nextAppearance.fontSize || 14}px`
  )
  document.documentElement.dataset.codeLineNumbers =
    nextAppearance.showCodeBlockLineNumbers === true ? 'on' : 'off'
}

export function normalizeLoadedAppSettings(appSettings) {
  const defaults = createDefaultSettings()
  const loadedGeneral = appSettings.general || {}
  const resolvedFileSaveMode = ['onChange', 'onBlur', 'manual'].includes(loadedGeneral.fileSaveMode)
    ? loadedGeneral.fileSaveMode
    : loadedGeneral.autoSaveNotes === false
      ? 'manual'
      : 'onChange'

  return {
    ...appSettings,
    general: {
      ...defaults.general,
      ...loadedGeneral,
      fileSaveMode: resolvedFileSaveMode,
      autoSaveNotes: resolvedFileSaveMode !== 'manual'
    },
    appearance: {
      ...defaults.appearance,
      ...(appSettings.appearance || {})
    },
    editor: {
      ...defaults.editor,
      ...(appSettings.editor || {})
    },
    hotkeys: resolveHotkeyMap(appSettings),
    cliTools: {
      overrides: Object.fromEntries(
        Object.entries(appSettings.cliTools?.overrides || {}).map(([k, v]) => [
          k,
          v && typeof v === 'object'
            ? { ...v, ...(v.execution ? { execution: { ...v.execution } } : {}) }
            : v
        ])
      ),
      customTools: Array.isArray(appSettings.cliTools?.customTools)
        ? appSettings.cliTools.customTools.map((t) => ({ ...t }))
        : []
    },
    ai: {
      ...defaults.ai,
      ...(appSettings.ai || {}),
      acp: {
        registryUrl: 'https://cdn.agentclientprotocol.com/registry/v1/latest/registry.json',
        activeAgentId: null,
        ...(appSettings.ai?.acp || {})
      }
    }
  }
}

export function computeSettingsSearchMatches({
  searchQuery,
  workspacePath,
  settings,
  acpInstalledAgents,
  skills
}) {
  const q = String(searchQuery || '').trim().toLowerCase()
  if (!q) return null

  const match = (...terms) => terms.some((t) => (t || '').toLowerCase().includes(q))
  return {
    generalWorkspace:
      Boolean(workspacePath) && match('workspace', 'nama workspace', 'deskripsi', 'jalur belajar'),
    generalPrefs: match('umum', 'general', 'konfirmasi hapus', 'tampilan awal', 'bahasa'),
    appearanceTheme: match('tampilan', 'appearance', 'tema', 'theme', 'dark', 'light', 'atom one', 'warna'),
    appearanceFont: match(
      'tampilan', 'appearance', 'font', 'tipografi', 'segoe ui', 'consolas',
      'roboto', 'cascadia', 'monospace', 'sans serif', 'ukuran teks'
    ),
    appearanceMath: match(
      'tampilan', 'appearance', 'matematika', 'math', 'pecahan',
      'frac', 'garis miring', 'slash', 'latex', 'rumus'
    ),
    appearanceCodeBlock: match(
      'tampilan', 'appearance', 'blok kode', 'code block', 'markdown',
      'nomor baris', 'line numbers', 'sintaks', 'salin'
    ),
    appearanceRoadmap: match(
      'tampilan', 'appearance', 'roadmap', 'edge', 'panah',
      'hover', 'initial', 'terminal', 'prasyarat', 'lanjutan', 'tetangga'
    ),
    appearancePractice: match(
      'tampilan', 'appearance', 'latihan', 'practice', 'navigasi',
      'navigasi soal', 'soal', 'grid', 'kiri', 'kanan', 'posisi'
    ),
    appearanceInlineTokens: match(
      'tampilan', 'appearance', 'chat', 'inline', 'referensi',
      'mention', 'skill', 'skills', 'warna', 'badge', 'penanda'
    ),
    appearanceCodeEditor: match(
      'tampilan', 'appearance', 'editor kode', 'font size', 'ukuran font',
      'word wrap', 'wrap', 'minimap', 'line numbers', 'nomor baris',
      'bracket', 'kurung', 'whitespace', 'spasi', 'ligatures', 'ligatur'
    ),
    editorSettings: match(
      'editor', 'simpan', 'penyimpanan', 'save', 'manual',
      'fokus', 'blur', 'perubahan', 'keybind', 'ctrl+s', 'auto save'
    ),
    codeEditorBehavior: match(
      'editor kode', 'kode', 'coding', 'kursor', 'caret', 'animasi',
      'tab', 'indentasi', 'kurung otomatis', 'auto closing', 'smooth scrolling'
    ),
    aiGeneral: match(
      'ai', 'general', 'chat', 'thread', 'posisi', 'tombol',
      'kiri', 'kanan', 'default', 'workspace', 'panel'
    ),
    hotkeys:
      match('pintasan', 'hotkey', 'hotkeys', 'shortcut', 'shortcuts', 'keybind', 'keyboard', 'ctrl') ||
      HOTKEY_ACTIONS.some((a) => match(a.label, a.category, settings.hotkeys?.[a.id] || a.defaultCombo)),
    cliTools:
      match(
        'bahasa', 'cli', 'compiler', 'runtime', 'python', 'py', 'python3',
        'node', 'javascript', 'typescript', 'gcc', 'g++', 'clang', 'clang++',
        'go', 'java', 'javac', 'rust', 'rustc', 'git', 'npm', 'npx',
        'uv', 'uvx', 'docker', 'path', 'executable'
      ) ||
      (settings.cliTools?.customTools || []).some((t) => match(t.name, t.command)),
    aiAcp:
      match('ai', 'acp', 'registry', 'agent', 'agen', 'eksternal', 'protocol', 'client', 'oauth', 'env', 'koneksi', 'model') ||
      acpInstalledAgents.some((a) => match(a.name, a.id, a.description)),
    aiSkills:
      match('ai', 'skill', 'skills', 'pseudocode', 'learn', 'create-soal') ||
      skills.some((s) => match(s.name, s.description))
  }
}

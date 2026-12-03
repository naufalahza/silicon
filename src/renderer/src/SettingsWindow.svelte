<script>
  import { onMount } from 'svelte'
  import {
    Search,
    SlidersHorizontal,
    Palette,
    Sparkles,
    Minus,
    Square,
    Copy,
    X,
    Eye,
    EyeOff,
    KeyRound,
    Server,
    Cpu,
    Plus,
    Pencil,
    Trash2,
    RefreshCw,
    RotateCcw,
    AlertCircle,
    CheckCircle2,
    ShieldCheck,
    Plug,
    Layers,
    ChevronDown,
    Code2,
    FileText,
    Keyboard,
    ExternalLink
  } from 'lucide-svelte'
  import SiliconIcon from './lib/components/SiliconIcon.svelte'
  import ExternalAgentsSettingsSection from './lib/components/ExternalAgentsSettingsSection.svelte'
  import {
    HOTKEY_ACTIONS,
    DEFAULT_HOTKEYS,
    eventToHotkeyCombo,
    normalizeHotkeyCombo,
    resolveHotkeyMap
  } from './lib/hotkeys.js'

  const NAV_TABS = [
    { id: 'general', label: 'Umum', icon: SlidersHorizontal, subtitle: 'Umum & Workspace' },
    { id: 'appearance', label: 'Tampilan', icon: Palette, subtitle: 'Tema & Tipografi' },
    { id: 'editor', label: 'Editor', icon: FileText, subtitle: 'Penyimpanan & Penulisan' },
    { id: 'code-editor', label: 'Editor Kode', icon: Code2, subtitle: 'Editor Latihan Coding' },
    { id: 'hotkeys', label: 'Pintasan', icon: Keyboard, subtitle: 'Pintasan Keyboard Aplikasi' },
    {
      id: 'ai',
      label: 'AI',
      icon: Sparkles,
      subtitle: 'Posisi & Tampilan Chat AI',
      children: [
        { id: 'llm-providers', label: 'Provider LLM', icon: KeyRound, subtitle: 'API Key Cloud & AI Lokal' },
        { id: 'external-agents', label: 'Agen Eksternal', icon: Plug, subtitle: 'Agen ACP Terinstal & Auth' },
        { id: 'skills', label: 'Skills', icon: Layers, subtitle: 'Pedoman & Skill Asisten AI' }
      ]
    }
  ]
  const ALLOWED_TABS = NAV_TABS.flatMap((t) => [
    t.id,
    ...(t.children ? t.children.map((c) => c.id) : [])
  ])

  function getHeaderBreadcrumbs(tabId) {
    for (const tab of NAV_TABS) {
      if (tab.id === tabId) return [tab.label]
      if (tab.children) {
        const child = tab.children.find((c) => c.id === tabId)
        if (child) return [tab.label, child.label]
      }
    }
    return ['Setelan']
  }

  const THEME_OPTIONS = [
    { id: 'atom-one-dark', label: 'Atom One Dark' },
    { id: 'atom-one-light', label: 'Atom One Light' }
  ]

  const FILE_SAVE_MODE_OPTIONS = [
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

  const ROADMAP_EDGE_MODE_OPTIONS = [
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

  const CLOUD_PROVIDERS = [
    {
      id: 'google',
      name: 'Google',
      subtitle: 'Gemini 2.5 Pro, Flash, Flash-Lite, dan seri Gemini lainnya',
      placeholder: 'AIza...',
      modelPlaceholder: 'contoh: gemini-2.5-flash',
      modelsUrl: 'https://ai.google.dev/gemini-api/docs/models',
      modelsLinkLabel: 'Daftar model Google Gemini'
    },
    {
      id: 'anthropic',
      name: 'Anthropic',
      subtitle: 'Claude Opus, Sonnet, dan Haiku',
      placeholder: 'sk-ant-...',
      modelPlaceholder: 'contoh: claude-sonnet-4-5',
      modelsUrl: 'https://docs.anthropic.com/en/docs/about-claude/models/overview',
      modelsLinkLabel: 'Daftar model Anthropic Claude'
    },
    {
      id: 'openai',
      name: 'OpenAI',
      subtitle: 'GPT-4.1, GPT-4o, dan seri penalaran o-series',
      placeholder: 'sk-...',
      modelPlaceholder: 'contoh: gpt-4o',
      modelsUrl: 'https://platform.openai.com/docs/models',
      modelsLinkLabel: 'Daftar model OpenAI'
    }
  ]

  function openExternalUrl(url) {
    if (!url) return
    window.api?.workspace?.openExternalUrl?.(url)
  }

  const AGENT_ROLE_OPTIONS = [
    { id: 'TEACHING_AGENT', label: 'Tutor AI' },
    { id: 'RESEARCH_AGENT', label: 'Riset Referensi' },
    { id: 'CODING_AGENT', label: 'Mentor Coding' },
    { id: 'EVALUATION_AGENT', label: 'Evaluator' }
  ]

  const initialParams =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams()
  const requestedTab = initialParams.get('tab')
  const startTab = ALLOWED_TABS.includes(requestedTab) ? requestedTab : 'general'

  // Active tab tetap dipertahankan selama interaksi; tidak pernah di-reset ke 'general' saat Apply/ubah nilai
  let activeTab = $state(startTab)
  let expandedMenus = $state({ ai: ['llm-providers', 'external-agents', 'skills'].includes(startTab) })
  let searchQuery = $state('')
  let isMaximized = $state(false)
  let isLoading = $state(false)
  let isApplying = $state(false)
  let applyFeedback = $state(null) // { type: 'success' | 'error', text: string } | null

  let workspacePath = $state(initialParams.get('workspace') || '')
  let workspaceDisplayName = $state(initialParams.get('workspaceName') || '')

  function createDefaultSettings() {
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
      ai: {
        chatButtonPosition: 'right',
        threadButtonPosition: 'right',
        openChatByDefault: false,
        openThreadByDefault: false,
        providers: {
          google: { enabled: true, defaultModel: 'Gemini 2.5 Flash' },
          anthropic: { enabled: false, defaultModel: 'Claude Sonnet 4.5' },
          openai: { enabled: false, defaultModel: 'GPT-4o' },
          ollama: { enabled: false, baseUrl: 'http://localhost:11434', defaultModel: 'llama3.3' },
          llamaCpp: { enabled: false, baseUrl: 'http://localhost:8080', defaultModel: 'local-model' }
        },
        acp: {
          registryUrl: 'https://cdn.agentclientprotocol.com/registry/v1/latest/registry.json',
          activeAgentId: null
        }
      }
    }
  }

  let settings = $state(createDefaultSettings())
  let workspaceNameInput = $state('')
  let workspaceDescInput = $state('')
  let savedSnapshot = $state('')

  // System Fonts
  let systemFonts = $state(['Segoe UI', 'Consolas', 'Roboto', 'Roboto Mono'])
  let isFontsLoading = $state(false)
  let hasLoadedFonts = $state(false)
  let sansFontFilter = $state('')
  let monoFontFilter = $state('')

  // Provider credentials & local connection testing
  let credentials = $state({
    google: { configured: false, masked: '' },
    anthropic: { configured: false, masked: '' },
    openai: { configured: false, masked: '' }
  })
  let apiKeyInputs = $state({ google: '', anthropic: '', openai: '' })
  let showApiKey = $state({ google: false, anthropic: false, openai: false })
  let savingKeyProvider = $state(null)

  let localTestStatus = $state({
    ollama: { testing: false, result: null },
    llamaCpp: { testing: false, result: null }
  })
  let acpInstalledAgents = $state([])
  let hasLoadedAiMetadata = $state(false)
  let isLoadingAiMetadata = $state(false)

  // Skills state
  let skills = $state([])

  // Hotkeys state
  let hotkeyFilterQuery = $state('')
  let hotkeyFilterMode = $state('all') // 'all' | 'assigned' | 'custom' | 'unassigned'
  let isFilterByHotkeyActive = $state(false)
  let hotkeyFilterCombo = $state('')
  let capturingActionId = $state(null)
  let hotkeyFilterInputEl = $state(null)

  function buildSnapshotString() {
    return JSON.stringify({
      settings: $state.snapshot(settings),
      workspaceNameInput: workspaceNameInput.trim(),
      workspaceDescInput
    })
  }

  let currentSnapshot = $derived(buildSnapshotString())
  let isDirty = $derived(Boolean(savedSnapshot) && currentSnapshot !== savedSnapshot)

  let saveDebounceTimer = null
  let inFlightSavePromise = null
  let needsFollowUpSave = false
  let isClosingWindow = $state(false)

  let filteredSansFonts = $derived.by(() => {
    const q = sansFontFilter.trim().toLowerCase()
    const base = systemFonts.includes(settings.appearance.fontSans)
      ? systemFonts
      : [settings.appearance.fontSans, ...systemFonts]
    if (!q) return base
    return base.filter((f) => f.toLowerCase().includes(q))
  })

  let filteredMonoFonts = $derived.by(() => {
    const q = monoFontFilter.trim().toLowerCase()
    const base = systemFonts.includes(settings.appearance.fontMono)
      ? systemFonts
      : [settings.appearance.fontMono, ...systemFonts]
    if (!q) return base
    return base.filter((f) => f.toLowerCase().includes(q))
  })

  let searchMatches = $derived.by(() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return null

    const match = (...terms) => terms.some((t) => (t || '').toLowerCase().includes(q))
    return {
      generalWorkspace:
        Boolean(workspacePath) && match('workspace', 'nama workspace', 'deskripsi', 'jalur belajar'),
      generalPrefs: match(
        'umum',
        'general',
        'konfirmasi hapus',
        'tampilan awal',
        'bahasa'
      ),
      appearanceTheme: match('tampilan', 'appearance', 'tema', 'theme', 'dark', 'light', 'atom one', 'warna'),
      appearanceFont: match(
        'tampilan',
        'appearance',
        'font',
        'tipografi',
        'segoe ui',
        'consolas',
        'roboto',
        'cascadia',
        'monospace',
        'sans serif',
        'ukuran teks'
      ),
      appearanceMath: match(
        'tampilan',
        'appearance',
        'matematika',
        'math',
        'pecahan',
        'frac',
        'garis miring',
        'slash',
        'latex',
        'rumus'
      ),
      appearanceRoadmap: match(
        'tampilan',
        'appearance',
        'roadmap',
        'edge',
        'panah',
        'hover',
        'initial',
        'terminal',
        'prasyarat',
        'lanjutan',
        'tetangga'
      ),
      appearancePractice: match(
        'tampilan',
        'appearance',
        'latihan',
        'practice',
        'navigasi',
        'navigasi soal',
        'soal',
        'grid',
        'kiri',
        'kanan',
        'posisi'
      ),
      appearanceInlineTokens: match(
        'tampilan',
        'appearance',
        'chat',
        'inline',
        'referensi',
        'mention',
        'skill',
        'skills',
        'warna',
        'badge',
        'penanda'
      ),
      appearanceCodeEditor: match(
        'tampilan',
        'appearance',
        'editor kode',
        'font size',
        'ukuran font',
        'word wrap',
        'wrap',
        'minimap',
        'line numbers',
        'nomor baris',
        'bracket',
        'kurung',
        'whitespace',
        'spasi',
        'ligatures',
        'ligatur'
      ),
      editorSettings: match(
        'editor',
        'simpan',
        'penyimpanan',
        'save',
        'manual',
        'fokus',
        'blur',
        'perubahan',
        'keybind',
        'ctrl+s',
        'auto save'
      ),
      codeEditorBehavior: match(
        'editor kode',
        'kode',
        'coding',
        'kursor',
        'caret',
        'animasi',
        'tab',
        'indentasi',
        'kurung otomatis',
        'auto closing',
        'smooth scrolling'
      ),
      aiGeneral: match(
        'ai',
        'general',
        'chat',
        'thread',
        'posisi',
        'tombol',
        'kiri',
        'kanan',
        'default',
        'workspace',
        'panel'
      ),
      aiProviders: match(
        'ai',
        'llm',
        'provider',
        'google',
        'gemini',
        'anthropic',
        'claude',
        'openai',
        'gpt',
        'api key',
        'ollama',
        'llama',
        'lokal',
        'local',
        'model',
        'nama model'
      ),
      hotkeys:
        match('pintasan', 'hotkey', 'hotkeys', 'shortcut', 'shortcuts', 'keybind', 'keyboard', 'ctrl') ||
        HOTKEY_ACTIONS.some((a) => match(a.label, a.category, settings.hotkeys?.[a.id] || a.defaultCombo)),
      aiAcp:
        match('ai', 'acp', 'registry', 'agent', 'agen', 'eksternal', 'protocol', 'client', 'oauth', 'env', 'koneksi') ||
        acpInstalledAgents.some((a) => match(a.name, a.id, a.description)),
      aiSkills:
        match('ai', 'skill', 'skills', 'pseudocode', 'interactive-design', 'create-field', 'create-soal') ||
        skills.some((s) => match(s.name, s.description))
    }
  })

  let hasAnySearchMatch = $derived(
    searchMatches ? Object.values(searchMatches).some(Boolean) : true
  )

  function getAgentLabel(agentId) {
    return AGENT_ROLE_OPTIONS.find((a) => a.id === agentId)?.label || agentId
  }

  function isValidHexColor(val) {
    return /^#[0-9a-fA-F]{6}$/.test(String(val || '').trim())
  }

  const INLINE_TOKEN_COLOR_SWATCHES = [
    { label: 'Biru', hex: '#61AFEF' },
    { label: 'Ungu', hex: '#C678DD' },
    { label: 'Cyan', hex: '#56B6C2' },
    { label: 'Hijau', hex: '#98C379' },
    { label: 'Kuning', hex: '#E5C07B' },
    { label: 'Oranye', hex: '#D19A66' },
    { label: 'Merah', hex: '#E06C75' }
  ]

  function getEffectiveInlineColor(kind) {
    const isDark = settings.appearance.theme !== 'atom-one-light'
    if (kind === 'mention') {
      return isValidHexColor(settings.appearance.mentionColor)
        ? settings.appearance.mentionColor
        : isDark
          ? '#61AFEF'
          : '#4078F2'
    }
    return isValidHexColor(settings.appearance.skillColor)
      ? settings.appearance.skillColor
      : isDark
        ? '#C678DD'
        : '#A626A4'
  }

  function applyVisualSettings(nextAppearance) {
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
    const safeFontSans = String(nextAppearance.fontSans || 'Segoe UI').replace(/['";\\]/g, '').trim() || 'Segoe UI'
    const safeFontMono = String(nextAppearance.fontMono || 'Consolas').replace(/['";\\]/g, '').trim() || 'Consolas'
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
  }

  function showApplyFeedback(type, text) {
    applyFeedback = { type, text }
    setTimeout(() => {
      if (applyFeedback?.text === text) {
        applyFeedback = null
      }
    }, 3500)
  }

  async function loadAiMetadata(force = false) {
    if (isLoadingAiMetadata || (hasLoadedAiMetadata && !force)) return
    isLoadingAiMetadata = true
    try {
      const [aiDetailsRes, installedRes] = await Promise.allSettled([
        window.api?.settings?.loadAiDetails(workspacePath || null),
        window.api?.acp?.listInstalled()
      ])
      if (aiDetailsRes.status === 'fulfilled' && aiDetailsRes.value) {
        if (aiDetailsRes.value.credentials) {
          credentials = aiDetailsRes.value.credentials
        }
        if (Array.isArray(aiDetailsRes.value.skills)) {
          skills = aiDetailsRes.value.skills
        }
      }
      if (installedRes.status === 'fulfilled' && Array.isArray(installedRes.value)) {
        acpInstalledAgents = installedRes.value
      }
      hasLoadedAiMetadata = true
    } finally {
      isLoadingAiMetadata = false
    }
  }

  function applyLoadedSettingsPayload(res) {
    if (res?.appSettings) {
      const loadedGeneral = res.appSettings.general || {}
      const resolvedFileSaveMode = ['onChange', 'onBlur', 'manual'].includes(loadedGeneral.fileSaveMode)
        ? loadedGeneral.fileSaveMode
        : loadedGeneral.autoSaveNotes === false
          ? 'manual'
          : 'onChange'
      settings = {
        ...res.appSettings,
        general: {
          ...createDefaultSettings().general,
          ...loadedGeneral,
          fileSaveMode: resolvedFileSaveMode,
          autoSaveNotes: resolvedFileSaveMode !== 'manual'
        },
        appearance: {
          ...createDefaultSettings().appearance,
          ...(res.appSettings.appearance || {})
        },
        editor: {
          ...createDefaultSettings().editor,
          ...(res.appSettings.editor || {})
        },
        hotkeys: resolveHotkeyMap(res.appSettings),
        ai: {
          ...createDefaultSettings().ai,
          ...(res.appSettings.ai || {}),
          providers: {
            ...createDefaultSettings().ai.providers,
            ...(res.appSettings.ai?.providers || {}),
            google: {
              ...createDefaultSettings().ai.providers.google,
              ...(res.appSettings.ai?.providers?.google || {})
            },
            anthropic: {
              ...createDefaultSettings().ai.providers.anthropic,
              ...(res.appSettings.ai?.providers?.anthropic || {})
            },
            openai: {
              ...createDefaultSettings().ai.providers.openai,
              ...(res.appSettings.ai?.providers?.openai || {})
            },
            ollama: {
              ...createDefaultSettings().ai.providers.ollama,
              ...(res.appSettings.ai?.providers?.ollama || {})
            },
            llamaCpp: {
              ...createDefaultSettings().ai.providers.llamaCpp,
              ...(res.appSettings.ai?.providers?.llamaCpp || {})
            }
          },
          acp: {
            registryUrl: 'https://cdn.agentclientprotocol.com/registry/v1/latest/registry.json',
            activeAgentId: null,
            ...(res.appSettings.ai?.acp || {})
          }
        }
      }
      applyVisualSettings(settings.appearance)
    }
    if (res?.credentials) {
      credentials = res.credentials
    }
    if (Array.isArray(res?.skills)) {
      skills = res.skills
    }
    if (workspacePath) {
      workspaceNameInput = res?.workspaceSettings?.workspaceName || workspaceDisplayName || ''
      workspaceDescInput = res?.workspaceSettings?.description ?? ''
      workspaceDisplayName = workspaceNameInput
    } else {
      workspaceNameInput = ''
      workspaceDescInput = ''
      skills = []
    }
    savedSnapshot = buildSnapshotString()
  }

  async function loadSettingsData(prefetched = null) {
    if (prefetched) {
      applyLoadedSettingsPayload(prefetched)
      isLoading = false
      return
    }
    const isInitialLoad = !savedSnapshot
    if (isInitialLoad) {
      isLoading = true
    }
    try {
      const res = await window.api?.settings?.load(workspacePath || null, {
        includeAiDetails: false
      })
      applyLoadedSettingsPayload(res)
    } catch (err) {
      showApplyFeedback('error', err?.message || 'Tidak dapat memuat setelan.')
    } finally {
      isLoading = false
    }
  }

  async function loadSystemFonts(forceRefresh = false) {
    if (isFontsLoading || (hasLoadedFonts && !forceRefresh)) return
    isFontsLoading = true
    try {
      const fontRes = await window.api?.system?.getFonts(forceRefresh)
      if (Array.isArray(fontRes?.fonts) && fontRes.fonts.length > 0) {
        systemFonts = fontRes.fonts
      }
      hasLoadedFonts = true
    } catch {
      // Gunakan daftar default bila gagal mendeteksi font sistem
    } finally {
      isFontsLoading = false
    }
  }

  function getAutoApplyDelay() {
    if (typeof document === 'undefined') return 15
    const el = document.activeElement
    if (!el) return 15
    if (el.tagName === 'TEXTAREA') return 250
    if (el.tagName === 'INPUT') {
      const type = (el.getAttribute('type') || 'text').toLowerCase()
      if (type === 'range') return 140
      if (['text', 'url', 'email', 'search', 'number'].includes(type)) return 250
    }
    return 15
  }

  async function performAutoSave() {
    if (saveDebounceTimer) {
      clearTimeout(saveDebounceTimer)
      saveDebounceTimer = null
    }
    if (inFlightSavePromise) {
      needsFollowUpSave = true
      return await inFlightSavePromise
    }

    const snapshotToSave = buildSnapshotString()
    if (!savedSnapshot || snapshotToSave === savedSnapshot) {
      return
    }

    const payload = {
      workspacePath: workspacePath || null,
      appSettings: $state.snapshot(settings),
      workspaceMeta: workspacePath
        ? {
            workspaceName: workspaceNameInput.trim(),
            description: workspaceDescInput
          }
        : null
    }

    isApplying = true
    const run = (async () => {
      try {
        const res = await window.api?.settings?.save(payload)
        savedSnapshot = snapshotToSave
        if (res?.workspaceSettings?.workspaceName) {
          workspaceDisplayName = res.workspaceSettings.workspaceName
        } else if (workspacePath && workspaceNameInput.trim()) {
          workspaceDisplayName = workspaceNameInput.trim()
        }
        if (
          !applyFeedback ||
          applyFeedback.type === 'error' ||
          applyFeedback.text === 'Perubahan diterapkan otomatis.'
        ) {
          showApplyFeedback('success', 'Perubahan diterapkan otomatis.')
        }
      } catch (err) {
        showApplyFeedback('error', err?.message || 'Gagal menerapkan perubahan setelan.')
      } finally {
        isApplying = false
        inFlightSavePromise = null
        if (needsFollowUpSave) {
          needsFollowUpSave = false
          if (buildSnapshotString() !== savedSnapshot) {
            performAutoSave()
          }
        }
      }
    })()

    inFlightSavePromise = run
    return await run
  }

  function scheduleAutoApply() {
    if (saveDebounceTimer) {
      clearTimeout(saveDebounceTimer)
      saveDebounceTimer = null
    }
    const delay = getAutoApplyDelay()
    saveDebounceTimer = setTimeout(() => {
      saveDebounceTimer = null
      performAutoSave()
    }, delay)
  }

  async function handleCloseWindow() {
    if (isClosingWindow) return
    isClosingWindow = true
    try {
      if (saveDebounceTimer) {
        clearTimeout(saveDebounceTimer)
        saveDebounceTimer = null
      }
      if (inFlightSavePromise) {
        await inFlightSavePromise
      }
      if (savedSnapshot && buildSnapshotString() !== savedSnapshot) {
        await performAutoSave()
      }
      window.api?.window?.close()
    } finally {
      isClosingWindow = false
    }
  }

  function syncActiveAcpAgentFromExternal(nextAgentId) {
    const clean = nextAgentId || null
    if (!settings?.ai?.acp) return
    settings.ai.acp.activeAgentId = clean
    if (savedSnapshot) {
      try {
        const parsed = JSON.parse(savedSnapshot)
        if (parsed?.settings?.ai?.acp) {
          parsed.settings.ai.acp.activeAgentId = clean
          savedSnapshot = JSON.stringify(parsed)
        }
      } catch {
        // Abaikan jika snapshot tidak valid
      }
    }
  }

  function resetTypographyDefaults() {
    settings.appearance.fontSans = 'Segoe UI'
    settings.appearance.fontMono = 'Consolas'
    settings.appearance.fontSize = 14
    sansFontFilter = ''
    monoFontFilter = ''
  }

  function resetCodeEditorVisualDefaults() {
    const def = createDefaultSettings().editor
    settings.editor.fontSize = def.fontSize
    settings.editor.lineNumbers = def.lineNumbers
    settings.editor.wordWrap = def.wordWrap
    settings.editor.minimap = def.minimap
    settings.editor.bracketPairColorization = def.bracketPairColorization
    settings.editor.renderWhitespace = def.renderWhitespace
    settings.editor.fontLigatures = def.fontLigatures
  }

  function resetCodeEditorBehaviorDefaults() {
    const def = createDefaultSettings().editor
    settings.editor.cursorSmoothCaretAnimation = def.cursorSmoothCaretAnimation
    settings.editor.tabSize = def.tabSize
    settings.editor.autoClosingBrackets = def.autoClosingBrackets
    settings.editor.smoothScrolling = def.smoothScrolling
  }

  async function handleSaveProviderKey(providerId) {
    const rawKey = (apiKeyInputs[providerId] || '').trim()
    if (!rawKey) return
    savingKeyProvider = providerId
    try {
      const updated = await window.api?.settings?.saveProviderKey({
        providerId,
        apiKey: rawKey
      })
      if (updated) {
        credentials = updated
      }
      apiKeyInputs[providerId] = ''
      settings.ai.providers[providerId].enabled = true
      showApplyFeedback('success', `Kunci API ${providerId.toUpperCase()} disimpan terenkripsi.`)
    } catch (err) {
      showApplyFeedback('error', err?.message || 'Gagal menyimpan kunci API.')
    } finally {
      savingKeyProvider = null
    }
  }

  async function handleClearProviderKey(providerId) {
    savingKeyProvider = providerId
    try {
      const updated = await window.api?.settings?.saveProviderKey({
        providerId,
        apiKey: ''
      })
      if (updated) {
        credentials = updated
      }
      apiKeyInputs[providerId] = ''
      showApplyFeedback('success', `Kunci API ${providerId.toUpperCase()} telah dihapus.`)
    } catch (err) {
      showApplyFeedback('error', err?.message || 'Gagal menghapus kunci API.')
    } finally {
      savingKeyProvider = null
    }
  }

  async function handleTestLocalProvider(providerId) {
    const baseUrl = settings.ai.providers[providerId]?.baseUrl || ''
    localTestStatus[providerId] = { testing: true, result: null }
    try {
      const res = await window.api?.settings?.testLocalProvider({
        providerId,
        baseUrl
      })
      localTestStatus[providerId] = { testing: false, result: res }
      if (res?.ok && res.models?.length > 0) {
        if (!settings.ai.providers[providerId].defaultModel) {
          settings.ai.providers[providerId].defaultModel = res.models[0]
        }
      }
    } catch (err) {
      localTestStatus[providerId] = {
        testing: false,
        result: { ok: false, models: [], message: err?.message || 'Gagal menguji koneksi lokal.' }
      }
    }
  }

  async function startCreateSkill() {
    if (!workspacePath) return
    try {
      const res = await window.api?.settings?.createSkillTab?.({ workspacePath })
      if (Array.isArray(res?.skills)) {
        skills = res.skills
      }
      if (!res?.ok) {
        showApplyFeedback('error', 'Jendela utama tidak tersedia untuk membuka editor skill.')
      }
    } catch (err) {
      showApplyFeedback('error', err?.message || 'Gagal membuat skill baru.')
    }
  }

  async function startEditSkill(skill) {
    if (!workspacePath || !skill?.id) return
    try {
      const res = await window.api?.settings?.openSkillTab?.({
        workspacePath,
        skillId: skill.id
      })
      if (!res?.ok) {
        showApplyFeedback('error', 'Jendela utama tidak tersedia untuk membuka editor skill.')
      }
    } catch (err) {
      showApplyFeedback('error', err?.message || 'Gagal membuka tab editor skill.')
    }
  }

  async function handleToggleSkill(skill) {
    if (!workspacePath) return
    try {
      const updated = await window.api?.settings?.toggleSkill({
        workspacePath,
        skillId: skill.id,
        enabled: !skill.enabled
      })
      if (Array.isArray(updated)) {
        skills = updated
      }
    } catch (err) {
      showApplyFeedback('error', err?.message || 'Gagal mengubah status skill.')
    }
  }

  async function handleDeleteSkill(skill) {
    if (!workspacePath || skill.isBuiltIn) return
    try {
      const updated = await window.api?.settings?.deleteSkill({
        workspacePath,
        skillId: skill.id
      })
      if (Array.isArray(updated)) {
        skills = updated
      }
      showApplyFeedback('success', `Skill "${skill.name}" dihapus dari workspace.`)
    } catch (err) {
      showApplyFeedback('error', err?.message || 'Gagal menghapus skill.')
    }
  }

  let hotkeyCounts = $derived.by(() => {
    const counts = {}
    const map = settings?.hotkeys || {}
    for (const action of HOTKEY_ACTIONS) {
      const combo = normalizeHotkeyCombo(map[action.id] ?? action.defaultCombo)
      if (!combo) continue
      counts[combo] = (counts[combo] || 0) + 1
    }
    return counts
  })

  let hasCustomHotkeys = $derived.by(() => {
    const map = settings?.hotkeys || {}
    return HOTKEY_ACTIONS.some((action) => {
      const current = normalizeHotkeyCombo(map[action.id] ?? action.defaultCombo)
      const def = normalizeHotkeyCombo(action.defaultCombo)
      return current !== def
    })
  })

  let filteredHotkeyActions = $derived.by(() => {
    const q = hotkeyFilterQuery.trim().toLowerCase()
    const targetCombo = normalizeHotkeyCombo(hotkeyFilterCombo)
    const map = settings?.hotkeys || {}

    return HOTKEY_ACTIONS.filter((action) => {
      const current = normalizeHotkeyCombo(map[action.id] ?? action.defaultCombo)
      const def = normalizeHotkeyCombo(action.defaultCombo)
      const isAssigned = Boolean(current)
      const isCustom = current !== def

      if (hotkeyFilterMode === 'assigned' && !isAssigned) return false
      if (hotkeyFilterMode === 'custom' && !isCustom) return false
      if (hotkeyFilterMode === 'unassigned' && isAssigned) return false

      if (targetCombo && current !== targetCombo) return false
      if (q) {
        const hay = `${action.label} ${action.category} ${current}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  })

  function assignHotkeyCombo(actionId, combo) {
    if (!actionId) return
    const next = normalizeHotkeyCombo(combo)
    settings.hotkeys = {
      ...(settings.hotkeys || {}),
      [actionId]: next
    }
  }

  function clearHotkeyCombo(actionId) {
    assignHotkeyCombo(actionId, '')
    if (capturingActionId === actionId) capturingActionId = null
  }

  function resetSingleHotkey(action) {
    assignHotkeyCombo(action.id, action.defaultCombo)
    if (capturingActionId === action.id) capturingActionId = null
  }

  function resetAllHotkeys() {
    settings.hotkeys = { ...DEFAULT_HOTKEYS }
    capturingActionId = null
  }

  function startHotkeyCapture(actionId) {
    isFilterByHotkeyActive = false
    capturingActionId = capturingActionId === actionId ? null : actionId
  }

  function toggleFilterByHotkeyMode() {
    capturingActionId = null
    if (isFilterByHotkeyActive) {
      isFilterByHotkeyActive = false
      hotkeyFilterCombo = ''
    } else {
      isFilterByHotkeyActive = true
    }
  }

  function handleSettingsWindowKeydown(e) {
    if (capturingActionId) {
      e.preventDefault()
      e.stopPropagation()
      if (e.key === 'Escape' && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey) {
        capturingActionId = null
        return
      }
      const combo = eventToHotkeyCombo(e)
      if (!combo) return
      assignHotkeyCombo(capturingActionId, combo)
      capturingActionId = null
      return
    }

    if (isFilterByHotkeyActive) {
      if (e.key === 'Escape' && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey) {
        e.preventDefault()
        e.stopPropagation()
        isFilterByHotkeyActive = false
        hotkeyFilterCombo = ''
        return
      }
      const combo = eventToHotkeyCombo(e)
      if (!combo) return
      e.preventDefault()
      e.stopPropagation()
      hotkeyFilterCombo = combo
      hotkeyFilterInputEl?.focus()
    }
  }

  $effect(() => {
    if (activeTab !== 'hotkeys' && !searchQuery.trim()) {
      capturingActionId = null
      isFilterByHotkeyActive = false
    }
  })

  $effect(() => {
    const isSearching = searchQuery.trim().length > 0
    if ((activeTab === 'appearance' || isSearching) && !hasLoadedFonts) {
      loadSystemFonts()
    }
    if (
      (['ai', 'llm-providers', 'external-agents', 'skills'].includes(activeTab) || isSearching) &&
      !hasLoadedAiMetadata
    ) {
      loadAiMetadata()
    }
  })

  $effect(() => {
    if (isLoading || !savedSnapshot) return
    applyVisualSettings(settings.appearance)
  })

  $effect(() => {
    const snap = currentSnapshot
    if (isLoading || !savedSnapshot || snap === savedSnapshot) return
    scheduleAutoApply()
  })

  onMount(() => {
    loadSettingsData()

    let unsubMax = null
    let unsubContext = null
    let unsubApplied = null
    let unsubSkills = null

    ;(async () => {
      try {
        isMaximized = (await window.api?.window?.isMaximized()) || false
        unsubMax = window.api?.window?.onMaximizedChanged((val) => {
          isMaximized = val
        })
      } catch {
        // Abaikan bila di luar Electron
      }

      try {
        unsubSkills = window.api?.settings?.onSkillsUpdated?.((payload) => {
          if (payload?.workspacePath && payload.workspacePath === workspacePath && Array.isArray(payload.skills)) {
            skills = payload.skills
          }
        })
      } catch {
        // Abaikan bila di luar Electron
      }

      try {
        unsubApplied = window.api?.settings?.onApplied((payload) => {
          if (payload?.appSettings?.ai?.acp !== undefined) {
            syncActiveAcpAgentFromExternal(payload.appSettings.ai.acp.activeAgentId || null)
          }
        })
      } catch {
        // Abaikan bila di luar Electron
      }

      try {
        unsubContext = window.api?.settings?.onContextChanged((ctx) => {
          const nextPath = ctx?.workspacePath || ''
          const nextName = ctx?.workspaceName || ''
          const pathChanged = nextPath !== workspacePath
          if (ctx?.tab && ALLOWED_TABS.includes(ctx.tab)) {
            activeTab = ctx.tab
            expandedMenus = {
              ai: ['llm-providers', 'external-agents', 'skills'].includes(ctx.tab)
            }
          }
          if (pathChanged) {
            if (saveDebounceTimer) {
              clearTimeout(saveDebounceTimer)
              saveDebounceTimer = null
            }
            workspacePath = nextPath
            workspaceDisplayName = nextName
            hasLoadedAiMetadata = false
          } else if (nextName && nextName !== workspaceDisplayName) {
            workspaceDisplayName = nextName
          }
          if (ctx?.initialData) {
            if (!saveDebounceTimer && !inFlightSavePromise) {
              loadSettingsData(ctx.initialData)
            }
          } else if (pathChanged) {
            loadSettingsData()
          }
        })
      } catch {
        // Abaikan bila di luar Electron
      }
    })()

    const handleBeforeUnload = () => {
      if (saveDebounceTimer) {
        clearTimeout(saveDebounceTimer)
        saveDebounceTimer = null
        performAutoSave()
      }
    }
    window.addEventListener('beforeunload', handleBeforeUnload)

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload)
      if (saveDebounceTimer) {
        clearTimeout(saveDebounceTimer)
        saveDebounceTimer = null
      }
      unsubMax?.()
      unsubContext?.()
      unsubApplied?.()
      unsubSkills?.()
    }
  })
</script>

<svelte:window onkeydown={handleSettingsWindowKeydown} />

<div
  class="h-screen w-screen flex flex-col bg-[var(--bg-primary)] text-[var(--text-primary)] font-sans select-none overflow-hidden"
>
  <!-- Top Window Titlebar (Separate Settings Window) -->
  <header
    class="h-8 w-full flex items-stretch justify-between pl-3 pr-0 bg-[var(--bg-secondary)] border-b border-[var(--border-color)] titlebar-drag shrink-0"
  >
    <div class="flex items-center gap-2 min-w-0">
      <SiliconIcon size={15} class="shrink-0" />
      <span class="text-xs font-medium text-[var(--text-primary)]">Setelan</span>
      {#if workspaceDisplayName}
        <span class="text-[11px] text-[var(--text-muted)]">·</span>
        <span class="text-[11px] font-mono text-[var(--text-secondary)] truncate max-w-[260px]">
          {workspaceDisplayName}
        </span>
      {/if}
    </div>

    <div class="flex items-stretch titlebar-no-drag shrink-0">
      <button
        type="button"
        onclick={() => window.api?.window?.minimize()}
        class="w-11 h-full flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
        aria-label="Minimize"
      >
        <Minus class="w-3.5 h-3.5 stroke-[1.8]" />
      </button>

      <button
        type="button"
        onclick={() => window.api?.window?.maximize()}
        class="w-11 h-full flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
        aria-label="Maximize"
      >
        {#if isMaximized}
          <Copy class="w-3 h-3 stroke-[1.8] rotate-90" />
        {:else}
          <Square class="w-3 h-3 stroke-[1.8]" />
        {/if}
      </button>

      <button
        type="button"
        onclick={handleCloseWindow}
        class="w-11 h-full flex items-center justify-center text-[var(--text-secondary)] hover:bg-[#E06C75] hover:text-white transition-colors"
        aria-label="Close"
      >
        <X class="w-4 h-4 stroke-[1.8]" />
      </button>
    </div>
  </header>

  <!-- Split-Pane Body -->
  <div class="flex-1 min-h-0 flex">
    <!-- Left Navigation Sidebar -->
    <aside
      class="w-[228px] shrink-0 bg-[var(--bg-secondary)] border-r border-[var(--border-color)] flex flex-col select-none"
    >
      <!-- Search Input ("Cari Pengaturan") -->
      <div class="p-3 border-b border-[var(--border-color)]/70">
        <div class="relative">
          <Search
            class="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
          />
          <input
            type="text"
            bind:value={searchQuery}
            placeholder="Cari Pengaturan..."
            class="w-full pl-8 pr-7 py-1.5 text-xs rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)] transition-colors"
          />
          {#if searchQuery}
            <button
              type="button"
              onclick={() => (searchQuery = '')}
              aria-label="Bersihkan pencarian"
              class="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              <X class="w-3 h-3" />
            </button>
          {/if}
        </div>
      </div>

      <!-- Category Tabs & Submenus -->
      <nav aria-label="Kategori Setelan" class="flex-1 overflow-y-auto p-2 space-y-1">
        {#each NAV_TABS as tab (tab.id)}
          {@const IconComp = tab.icon}
          {@const hasChildren = Boolean(tab.children?.length)}
          {@const isExpanded = Boolean(expandedMenus[tab.id])}
          {@const isActive = !searchQuery.trim() && activeTab === tab.id}
          {@const isChildActive =
            !searchQuery.trim() &&
            hasChildren &&
            tab.children.some((c) => c.id === activeTab)}
          <div>
            <div
              class="relative w-full rounded-lg flex items-center transition-colors {isActive
                ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]'
                : isChildActive
                  ? 'text-[var(--text-primary)] hover:bg-[var(--bg-surface)]/70'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]/70'}"
            >
              {#if isActive}
                <span
                  class="absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-r bg-[var(--accent-blue)]"
                  aria-hidden="true"
                ></span>
              {/if}
              <button
                type="button"
                onclick={() => {
                  searchQuery = ''
                  activeTab = tab.id
                }}
                class="flex-1 min-w-0 text-left px-3 py-2 flex items-center gap-2.5 focus:outline-none"
              >
                <IconComp
                  class="w-4 h-4 shrink-0 {isActive || isChildActive
                    ? 'text-[var(--accent-blue)]'
                    : 'text-[var(--text-secondary)]'}"
                />
                <div class="min-w-0 flex-1">
                  <div class="text-xs font-medium leading-tight truncate">{tab.label}</div>
                </div>
              </button>
              {#if hasChildren}
                <button
                  type="button"
                  onclick={(e) => {
                    e.stopPropagation()
                    expandedMenus = { ...expandedMenus, [tab.id]: !isExpanded }
                  }}
                  aria-label={isExpanded ? 'Tutup submenu ' + tab.label : 'Buka submenu ' + tab.label}
                  aria-expanded={isExpanded}
                  class="mr-1.5 p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors shrink-0"
                >
                  <ChevronDown
                    class="w-3.5 h-3.5 transition-transform duration-150 {isExpanded ? 'rotate-0' : '-rotate-90'}"
                  />
                </button>
              {/if}
            </div>

            {#if hasChildren && isExpanded}
              <div class="ml-4 pl-2 border-l border-[var(--border-color)]/70 space-y-0.5 mt-1">
                {#each tab.children as child (child.id)}
                  {@const ChildIcon = child.icon}
                  {@const isSubActive = !searchQuery.trim() && activeTab === child.id}
                  <button
                    type="button"
                    onclick={() => {
                      searchQuery = ''
                      activeTab = child.id
                    }}
                    class="relative w-full text-left px-2.5 py-1.5 rounded-lg flex items-center gap-2 transition-colors focus:outline-none {isSubActive
                      ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]/70'}"
                  >
                    {#if isSubActive}
                      <span
                        class="absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-r bg-[var(--accent-blue)]"
                        aria-hidden="true"
                      ></span>
                    {/if}
                    <ChildIcon
                      class="w-3.5 h-3.5 shrink-0 {isSubActive
                        ? 'text-[var(--accent-blue)]'
                        : 'text-[var(--text-secondary)]'}"
                    />
                    <div class="min-w-0 flex-1">
                      <div class="text-xs font-medium leading-tight truncate">{child.label}</div>
                    </div>
                  </button>
                {/each}
              </div>
            {/if}
          </div>
        {/each}
      </nav>
    </aside>

    <!-- Right Content & Sticky Apply Footer -->
    <section class="flex-1 flex flex-col min-w-0 bg-[var(--bg-primary)]">
      <!-- Content Section Header -->
      <div
        class="h-11 px-6 border-b border-[var(--border-color)] flex items-center justify-between shrink-0"
      >
        <h1 class="text-sm font-semibold text-[var(--text-primary)] truncate flex items-center gap-1.5">
          {#if searchQuery.trim()}
            <span>Hasil Pencarian Setelan</span>
          {:else}
            {@const crumbs = getHeaderBreadcrumbs(activeTab)}
            {#each crumbs as crumb, idx}
              {#if idx > 0}
                <span class="text-[var(--text-muted)] font-normal">/</span>
              {/if}
              <span class={idx < crumbs.length - 1 ? 'text-[var(--text-secondary)] font-medium' : 'text-[var(--text-primary)]'}>
                {crumb}
              </span>
            {/each}
          {/if}
        </h1>
        {#if isApplying}
          <span
            class="inline-flex items-center gap-1.5 text-[11px] px-2 py-0.5 rounded-full bg-[var(--accent-blue)]/15 text-[var(--accent-blue)] border border-[var(--accent-blue)]/30 shrink-0"
          >
            <RefreshCw class="w-3 h-3 animate-spin" />
            Menerapkan...
          </span>
        {:else if applyFeedback?.type === 'success'}
          <span
            class="inline-flex items-center gap-1.5 text-[11px] px-2.5 py-0.5 rounded-full bg-[var(--accent-green)]/12 text-[var(--accent-green)] border border-[var(--accent-green)]/30 max-w-[320px] truncate shrink-0"
            title={applyFeedback.text}
          >
            <CheckCircle2 class="w-3 h-3 shrink-0" />
            <span class="truncate">{applyFeedback.text}</span>
          </span>
        {:else if applyFeedback?.type === 'error'}
          <div class="flex items-center gap-2 shrink-0 min-w-0">
            <span
              class="inline-flex items-center gap-1.5 text-[11px] px-2.5 py-0.5 rounded-full bg-[var(--accent-red)]/15 text-[var(--accent-red)] border border-[var(--accent-red)]/30 max-w-[280px] truncate"
              title={applyFeedback.text}
            >
              <AlertCircle class="w-3 h-3 shrink-0" />
              <span class="truncate">{applyFeedback.text}</span>
            </span>
            {#if isDirty}
              <button
                type="button"
                onclick={() => performAutoSave()}
                disabled={isApplying}
                class="px-2.5 py-1 rounded-md text-[11px] font-medium border border-[var(--accent-red)]/40 bg-[var(--accent-red)]/10 text-[var(--accent-red)] hover:bg-[var(--accent-red)]/20 disabled:opacity-50 transition-colors shrink-0"
              >
                Coba Lagi
              </button>
            {/if}
          </div>
        {/if}
      </div>

      <!-- Scrollable Settings Body -->
      <div class="flex-1 overflow-y-auto px-6 py-5 space-y-7 select-text">
        {#if isLoading}
          <div class="py-12 flex items-center justify-center gap-2 text-xs text-[var(--text-secondary)]">
            <RefreshCw class="w-4 h-4 animate-spin text-[var(--accent-blue)]" />
            <span>Memuat konfigurasi setelan...</span>
          </div>
        {:else if searchQuery.trim() && !hasAnySearchMatch}
          <div class="py-14 text-center space-y-1.5">
            <p class="text-sm font-medium text-[var(--text-primary)]">
              Tidak ada setelan yang cocok
            </p>
            <p class="text-xs text-[var(--text-muted)]">
              Coba kata kunci lain seperti "tema", "font", "simpan", "kursor", "roadmap", "provider", atau "skill".
            </p>
          </div>
        {:else}
          <!-- =========================================================
               SECTION: GENERAL
          ========================================================== -->
          {#if (!searchQuery.trim() && activeTab === 'general') || searchMatches?.generalWorkspace || searchMatches?.generalPrefs}
            {#if (!searchQuery.trim() || searchMatches?.generalWorkspace) && workspacePath}
              <div class="space-y-3">
                <div>
                  <h2 class="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                    Workspace Aktif
                  </h2>
                  <p class="text-xs text-[var(--text-muted)] mt-0.5">
                    Identitas dan metadata pembelajaran untuk workspace yang sedang dibuka.
                  </p>
                </div>

                <div
                  class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 space-y-4"
                >
                  <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 items-center">
                    <label for="set-ws-name" class="text-xs font-medium text-[var(--text-primary)]">
                      Nama Workspace
                    </label>
                    <input
                      id="set-ws-name"
                      type="text"
                      bind:value={workspaceNameInput}
                      class="sm:col-span-2 px-3 py-1.5 text-xs rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)]"
                    />
                  </div>

                  <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 items-start">
                    <label for="set-ws-desc" class="text-xs font-medium text-[var(--text-primary)] pt-1.5">
                      Deskripsi Singkat
                    </label>
                    <textarea
                      id="set-ws-desc"
                      rows="2"
                      bind:value={workspaceDescInput}
                      placeholder="Tuliskan fokus pembelajaran pada workspace ini..."
                      class="sm:col-span-2 px-3 py-1.5 text-xs rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)] resize-none"
                    ></textarea>
                  </div>
                </div>
              </div>
            {/if}

            {#if !searchQuery.trim() || searchMatches?.generalPrefs}
              <div class="space-y-3">
                <div>
                  <h2 class="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                    Preferensi Aplikasi
                  </h2>
                  <p class="text-xs text-[var(--text-muted)] mt-0.5">
                    Konfirmasi tindakan, tampilan awal, dan preferensi bahasa antarmuka.
                  </p>
                </div>

                <div
                  class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] divide-y divide-[var(--border-color)]/60"
                >
                  <!-- Confirm Delete -->
                  <div class="p-4 flex items-center justify-between gap-4">
                    <div>
                      <div class="text-xs font-medium text-[var(--text-primary)]">
                        Konfirmasi Sebelum Menghapus
                      </div>
                      <div class="text-[11px] text-[var(--text-muted)] mt-0.5">
                        Tampilkan dialog konfirmasi saat menghapus catatan, bidang, atau skill.
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={settings.general.confirmBeforeDelete}
                      aria-label="Konfirmasi Sebelum Menghapus"
                      onclick={() =>
                        (settings.general.confirmBeforeDelete =
                          !settings.general.confirmBeforeDelete)}
                      class="w-9 h-5 rounded-full transition-colors p-0.5 shrink-0 {settings.general.confirmBeforeDelete
                        ? 'bg-[var(--accent-blue)]'
                        : 'bg-[var(--border-color)]'}"
                    >
                      <span
                        class="block w-4 h-4 rounded-full bg-white shadow transition-transform {settings.general.confirmBeforeDelete
                          ? 'translate-x-4'
                          : 'translate-x-0'}"
                      ></span>
                    </button>
                  </div>

                  <!-- Default Workspace View -->
                  <div class="p-4 flex items-center justify-between gap-4">
                    <div>
                      <div class="text-xs font-medium text-[var(--text-primary)]">
                        Tampilan Awal Saat Membuka Workspace
                      </div>
                      <div class="text-[11px] text-[var(--text-muted)] mt-0.5">
                        Pilih panel yang langsung terbuka saat memasuki ruang kerja.
                      </div>
                    </div>
                    <select
                      bind:value={settings.general.defaultWorkspaceView}
                      class="px-3 py-1.5 text-xs rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)]"
                    >
                      <option value="graph">Graph View</option>
                      <option value="graph-with-tree">Graph View + Pohon Folder</option>
                    </select>
                  </div>

                  <!-- Language -->
                  <div class="p-4 flex items-center justify-between gap-4">
                    <div>
                      <div class="text-xs font-medium text-[var(--text-primary)]">
                        Bahasa Antarmuka
                      </div>
                      <div class="text-[11px] text-[var(--text-muted)] mt-0.5">
                        Bahasa yang digunakan pada menu, navigasi, dan umpan balik pembelajaran.
                      </div>
                    </div>
                    <select
                      bind:value={settings.general.language}
                      class="px-3 py-1.5 text-xs rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)]"
                    >
                      <option value="id">Bahasa Indonesia</option>
                      <option value="en">English</option>
                    </select>
                  </div>
                </div>
              </div>
            {/if}
          {/if}

          <!-- =========================================================
               SECTION: APPEARANCE
          ========================================================== -->
          {#if (!searchQuery.trim() && activeTab === 'appearance') || searchMatches?.appearanceTheme || searchMatches?.appearanceFont || searchMatches?.appearanceMath || searchMatches?.appearanceRoadmap || searchMatches?.appearancePractice || searchMatches?.appearanceInlineTokens || searchMatches?.appearanceCodeEditor}
            {#if !searchQuery.trim() || searchMatches?.appearanceTheme}
              <div class="space-y-3">
                <div>
                  <h2 class="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                    Tema Warna
                  </h2>
                  <p class="text-xs text-[var(--text-muted)] mt-0.5">
                    Palet warna default bergaya IDE untuk kenyamanan membaca dan menulis jangka panjang.
                  </p>
                </div>

                <div
                  class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4"
                >
                  <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
                    <div>
                      <label for="theme-combobox" class="text-xs font-medium text-[var(--text-primary)]">
                        Tema Antarmuka
                      </label>
                      <p class="text-[11px] text-[var(--text-muted)] mt-0.5">
                        Default: Atom One Dark
                      </p>
                    </div>
                    <div class="sm:col-span-2 flex items-center gap-3">
                      <select
                        id="theme-combobox"
                        bind:value={settings.appearance.theme}
                        class="flex-1 px-3 py-1.5 text-xs rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)]"
                      >
                        {#each THEME_OPTIONS as opt (opt.id)}
                          <option value={opt.id}>{opt.label}</option>
                        {/each}
                      </select>
                    </div>
                  </div>
                </div>
              </div>
            {/if}

            {#if !searchQuery.trim() || searchMatches?.appearanceFont}
              <div class="space-y-3">
                <div class="flex items-center justify-between gap-2">
                  <div>
                    <h2 class="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                      Tipografi Sistem
                    </h2>
                    <p class="text-xs text-[var(--text-muted)] mt-0.5">
                      Pilih font yang terinstal pada sistem operasi Anda
                    </p>
                  </div>
                  <button
                    type="button"
                    onclick={resetTypographyDefaults}
                    class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                  >
                    <RotateCcw class="w-3 h-3" />
                    <span>Reset Default</span>
                  </button>
                </div>

                <div
                  class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 space-y-4"
                >
                  <!-- Sans Serif Font Picker -->
                  <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 items-start">
                    <div>
                      <label for="font-sans-select" class="text-xs font-medium text-[var(--text-primary)]">
                        Font Antarmuka (Sans Serif)
                      </label>
                      <p class="text-[11px] text-[var(--text-muted)] mt-0.5">
                        Default: Segoe UI
                      </p>
                    </div>
                    <div class="sm:col-span-2 space-y-1.5">
                      <input
                        type="text"
                        bind:value={sansFontFilter}
                        placeholder="Filter font sistem (mis. Roboto, Inter, Segoe)..."
                        class="w-full px-3 py-1 text-[11px] rounded-md border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)]"
                      />
                      <select
                        id="font-sans-select"
                        bind:value={settings.appearance.fontSans}
                        class="w-full px-3 py-1.5 text-xs rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)]"
                      >
                        {#each filteredSansFonts as fontName (fontName)}
                          <option value={fontName}>{fontName}</option>
                        {/each}
                      </select>
                    </div>
                  </div>

                  <!-- Monospace Font Picker -->
                  <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 items-start pt-3 border-t border-[var(--border-color)]/60">
                    <div>
                      <label for="font-mono-select" class="text-xs font-medium text-[var(--text-primary)]">
                        Font Kode & Path (Monospace)
                      </label>
                      <p class="text-[11px] text-[var(--text-muted)] mt-0.5">
                        Default: Consolas
                      </p>
                    </div>
                    <div class="sm:col-span-2 space-y-1.5">
                      <input
                        type="text"
                        bind:value={monoFontFilter}
                        placeholder="Filter font monospace (mis. Cascadia, JetBrains, Consolas)..."
                        class="w-full px-3 py-1 text-[11px] rounded-md border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)]"
                      />
                      <select
                        id="font-mono-select"
                        bind:value={settings.appearance.fontMono}
                        class="w-full px-3 py-1.5 text-xs rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)]"
                      >
                        {#each filteredMonoFonts as fontName (fontName)}
                          <option value={fontName}>{fontName}</option>
                        {/each}
                      </select>
                    </div>
                  </div>

                  <!-- Font Size -->
                  <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center pt-3 border-t border-[var(--border-color)]/60">
                    <div>
                      <label
                        for="font-size-slider"
                        class="text-xs font-medium text-[var(--text-primary)]"
                      >
                        Ukuran Teks Catatan
                      </label>
                      <p class="text-[11px] text-[var(--text-muted)] mt-0.5">
                        Skala pembacaan editor (10px – 24px)
                      </p>
                    </div>
                    <div class="sm:col-span-2 space-y-1.5">
                      <div class="flex items-center gap-3">
                        <input
                          id="font-size-slider"
                          type="range"
                          min={10}
                          max={24}
                          step={1}
                          bind:value={settings.appearance.fontSize}
                          aria-label="Ukuran Teks Catatan"
                          style="--range-pct: {Math.max(0, Math.min(100, (((Number(settings.appearance.fontSize) || 14) - 10) / 14) * 100))}%;"
                          class="settings-range-slider flex-1 cursor-pointer focus:outline-none"
                        />
                        <span
                          class="min-w-[48px] text-center px-2 py-1 rounded-md text-xs font-mono font-semibold border border-[var(--accent-blue)]/40 bg-[var(--accent-blue)]/12 text-[var(--accent-blue)] tabular-nums shrink-0"
                        >
                          {settings.appearance.fontSize}px
                        </span>
                      </div>
                      <div class="flex items-center justify-between text-[10px] font-mono text-[var(--text-muted)] pr-[60px]">
                        <span>10px</span>
                        <span>14px</span>
                        <span>24px</span>
                      </div>
                    </div>
                  </div>

                  <!-- Live Preview -->
                  <div
                    class="rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] p-3.5 space-y-2"
                  >
                    <div class="text-[10px] uppercase tracking-wider font-semibold text-[var(--text-muted)]">
                      Pratinjau Tipografi
                    </div>
                    <p
                      class="text-[var(--text-primary)] leading-relaxed"
                      style="font-family: '{settings.appearance.fontSans}', 'Segoe UI', 'Roboto', sans-serif; font-size: {settings.appearance.fontSize}px;"
                    >
                      Pemahaman arsitektur perangkat lunak dibangun melalui catatan terstruktur dan uji mandiri.
                    </p>
                    <pre
                      class="text-xs px-2.5 py-2 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-color)]/70 text-[var(--accent-cyan)] overflow-x-auto"
                      style="font-family: '{settings.appearance.fontMono}', 'Consolas', 'Roboto Mono', monospace;"
                    >func binarySearch(arr []int, target int) int {'{'} return mid {'}'}</pre>
                  </div>
                </div>
              </div>
            {/if}

            {#if !searchQuery.trim() || searchMatches?.appearanceMath}
              <div class="space-y-3">
                <div>
                  <h2 class="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                    Notasi Matematika & LaTeX
                  </h2>
                  <p class="text-xs text-[var(--text-muted)] mt-0.5">
                    Keterbacaan rumus pada chat, soal probing, latihan, dan catatan Markdown.
                  </p>
                </div>

                <div
                  class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] divide-y divide-[var(--border-color)]/60"
                >
                  <div class="p-4 flex items-center justify-between gap-4">
                    <div>
                      <div class="text-xs font-medium text-[var(--text-primary)]">
                        Ringkas Pecahan Inline
                      </div>
                      <div class="text-[11px] text-[var(--text-muted)] mt-0.5 leading-relaxed">
                        Menampilkan pecahan singkat pada teks inline dengan garis miring (mis. dy/dx) agar variabel tetap jelas dan tidak mengecil.
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={settings.appearance.compactInlineMathHover !== false}
                      aria-label="Ringkas Pecahan Inline"
                      onclick={() =>
                        (settings.appearance.compactInlineMathHover =
                          settings.appearance.compactInlineMathHover === false)}
                      class="w-9 h-5 rounded-full transition-colors p-0.5 shrink-0 {settings.appearance.compactInlineMathHover !== false
                        ? 'bg-[var(--accent-blue)]'
                        : 'bg-[var(--border-color)]'}"
                    >
                      <span
                        class="block w-4 h-4 rounded-full bg-white shadow transition-transform {settings.appearance.compactInlineMathHover !== false
                          ? 'translate-x-4'
                          : 'translate-x-0'}"
                      ></span>
                    </button>
                  </div>
                </div>
              </div>
            {/if}

            {#if !searchQuery.trim() || searchMatches?.appearanceRoadmap}
              {@const activeEdgeMode = ROADMAP_EDGE_MODE_OPTIONS.find((o) => o.id === (settings.appearance.roadmapHoverEdgeMode || 'both')) || ROADMAP_EDGE_MODE_OPTIONS[2]}
              <div class="space-y-3">
                <div>
                  <h2 class="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                    Roadmap
                  </h2>
                  <p class="text-xs text-[var(--text-muted)] mt-0.5">
                    Kontrol visibilitas panah (edge) antar-topik agar tampilan roadmap tetap bersih dan terbaca.
                  </p>
                </div>
                <div
                  class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4"
                >
                  <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 items-start">
                    <div class="sm:col-span-2">
                      <label
                        for="roadmap-edge-mode-combobox"
                        class="text-xs font-medium text-[var(--text-primary)]"
                      >
                        Relasi Tetangga Saat Hover Node
                      </label>
                      <p class="text-[11px] text-[var(--text-muted)] mt-0.5 leading-relaxed">
                        {activeEdgeMode.description}
                      </p>
                    </div>
                    <div class="sm:col-span-1 flex sm:justify-end">
                      <select
                        id="roadmap-edge-mode-combobox"
                        bind:value={settings.appearance.roadmapHoverEdgeMode}
                        class="w-full px-3 py-1.5 text-xs rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)]"
                      >
                        {#each ROADMAP_EDGE_MODE_OPTIONS as opt (opt.id)}
                          <option value={opt.id}>{opt.label}</option>
                        {/each}
                      </select>
                    </div>
                  </div>
                </div>
              </div>
            {/if}

            {#if !searchQuery.trim() || searchMatches?.appearanceInlineTokens}
              {@const effectiveMentionHex = getEffectiveInlineColor('mention')}
              {@const effectiveSkillHex = getEffectiveInlineColor('skill')}
              <div class="space-y-3">
                <div class="flex items-center justify-between gap-2">
                  <div>
                    <h2 class="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                      Penanda Inline Chat AI
                    </h2>
                    <p class="text-xs text-[var(--text-muted)] mt-0.5">
                      Atur warna komponen inline untuk referensi (<span class="font-mono">@</span>) dan skill (<span class="font-mono">/</span>) di kolom ketik &amp; gelembung pesan.
                    </p>
                  </div>
                  <button
                    type="button"
                    onclick={() => {
                      settings.appearance.mentionColor = ''
                      settings.appearance.skillColor = ''
                    }}
                    class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                  >
                    <RotateCcw class="w-3 h-3" />
                    <span>Ikuti Tema</span>
                  </button>
                </div>

                <div class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 space-y-4">
                  <!-- Warna Referensi @ -->
                  <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 items-start">
                    <div>
                      <label for="inline-mention-color" class="text-xs font-medium text-[var(--text-primary)]">
                        Warna Referensi (<span class="font-mono">@</span>)
                      </label>
                      <p class="text-[11px] text-[var(--text-muted)] mt-0.5">
                        Untuk bidang, catatan, dan sumber belajar.
                      </p>
                    </div>
                    <div class="sm:col-span-2 flex flex-wrap items-center gap-2">
                      <label
                        class="inline-flex items-center gap-2 px-2 py-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] cursor-pointer"
                        title="Pilih warna kustom referensi"
                      >
                        <input
                          id="inline-mention-color"
                          type="color"
                          value={effectiveMentionHex}
                          oninput={(e) => (settings.appearance.mentionColor = e.currentTarget.value.toUpperCase())}
                          class="w-5 h-5 rounded border-0 bg-transparent p-0 cursor-pointer"
                        />
                        <span class="text-[11px] font-mono text-[var(--text-primary)]">
                          {settings.appearance.mentionColor || 'Otomatis'}
                        </span>
                      </label>
                      <div class="flex items-center gap-1.5">
                        {#each INLINE_TOKEN_COLOR_SWATCHES as sw (sw.hex)}
                          <button
                            type="button"
                            title={sw.label}
                            onclick={() => (settings.appearance.mentionColor = sw.hex)}
                            class="w-4 h-4 rounded-full transition-transform hover:scale-110 {effectiveMentionHex.toUpperCase() === sw.hex ? 'ring-2 ring-offset-1 ring-offset-[var(--bg-surface)] ring-[var(--text-primary)]' : ''}"
                            style="background-color: {sw.hex};"
                          ></button>
                        {/each}
                      </div>
                    </div>
                  </div>

                  <!-- Warna Skill / -->
                  <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 items-start pt-3 border-t border-[var(--border-color)]/60">
                    <div>
                      <label for="inline-skill-color" class="text-xs font-medium text-[var(--text-primary)]">
                        Warna Skill (<span class="font-mono">/</span>)
                      </label>
                      <p class="text-[11px] text-[var(--text-muted)] mt-0.5">
                        Untuk perintah dan skill AI inline.
                      </p>
                    </div>
                    <div class="sm:col-span-2 flex flex-wrap items-center gap-2">
                      <label
                        class="inline-flex items-center gap-2 px-2 py-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] cursor-pointer"
                        title="Pilih warna kustom skill"
                      >
                        <input
                          id="inline-skill-color"
                          type="color"
                          value={effectiveSkillHex}
                          oninput={(e) => (settings.appearance.skillColor = e.currentTarget.value.toUpperCase())}
                          class="w-5 h-5 rounded border-0 bg-transparent p-0 cursor-pointer"
                        />
                        <span class="text-[11px] font-mono text-[var(--text-primary)]">
                          {settings.appearance.skillColor || 'Otomatis'}
                        </span>
                      </label>
                      <div class="flex items-center gap-1.5">
                        {#each INLINE_TOKEN_COLOR_SWATCHES as sw (sw.hex)}
                          <button
                            type="button"
                            title={sw.label}
                            onclick={() => (settings.appearance.skillColor = sw.hex)}
                            class="w-4 h-4 rounded-full transition-transform hover:scale-110 {effectiveSkillHex.toUpperCase() === sw.hex ? 'ring-2 ring-offset-1 ring-offset-[var(--bg-surface)] ring-[var(--text-primary)]' : ''}"
                            style="background-color: {sw.hex};"
                          ></button>
                        {/each}
                      </div>
                    </div>
                  </div>

                  <!-- Pratinjau Penanda Inline -->
                  <div class="rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] p-3 space-y-1.5">
                    <div class="text-[10px] uppercase tracking-wider font-semibold text-[var(--text-muted)]">
                      Pratinjau Penanda Inline
                    </div>
                    <p class="text-xs text-[var(--text-primary)] leading-relaxed">
                      Tolong buatkan contoh soal untuk
                      <span class="inline-chat-token inline-chat-token-mention">@Struktur Data</span>
                      menggunakan
                      <span class="inline-chat-token inline-chat-token-skill">/pseudocode</span>
                      dan evaluasi dengan
                      <span class="inline-chat-token inline-chat-token-skill">/create-soal</span>.
                    </p>
                  </div>
                </div>
              </div>
            {/if}

            {#if !searchQuery.trim() || searchMatches?.appearancePractice}
              <div class="space-y-3">
                <div>
                  <h2 class="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                    Latihan
                  </h2>
                  <p class="text-xs text-[var(--text-muted)] mt-0.5">
                    Atur tata letak panel navigasi struktur sub-soal saat mengerjakan latihan soal bertingkat.
                  </p>
                </div>
                <div
                  class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4"
                >
                  <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
                    <div class="sm:col-span-2">
                      <label
                        for="practice-nav-pos-combobox"
                        class="text-xs font-medium text-[var(--text-primary)]"
                      >
                        Posisi Navigasi Sub-Soal
                      </label>
                      <p class="text-[11px] text-[var(--text-muted)] mt-0.5 leading-relaxed">
                        Pilih sisi tampilan panel struktur sub-soal di samping lembar latihan soal bertingkat.
                      </p>
                    </div>
                    <div class="sm:col-span-1 flex sm:justify-end">
                      <select
                        id="practice-nav-pos-combobox"
                        bind:value={settings.appearance.practiceNavigatorPosition}
                        class="w-full px-3 py-1.5 text-xs rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)]"
                      >
                        <option value="left">Kiri (Default)</option>
                        <option value="right">Kanan</option>
                      </select>
                    </div>
                  </div>
                </div>
              </div>
            {/if}

            {#if !searchQuery.trim() || searchMatches?.appearanceCodeEditor}
              <div class="space-y-3">
                <div class="flex items-start justify-between gap-3">
                  <div>
                    <h2 class="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                      Tampilan Editor Kode
                    </h2>
                    <p class="text-xs text-[var(--text-muted)] mt-0.5">
                      Sesuaikan visual editor kode pada halaman Latihan Coding.
                    </p>
                  </div>
                  <button
                    type="button"
                    onclick={resetCodeEditorVisualDefaults}
                    class="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors shrink-0"
                  >
                    <RotateCcw class="w-3 h-3" />
                    <span>Reset Default</span>
                  </button>
                </div>

                <div class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] divide-y divide-[var(--border-color)]/60">
                <!-- Font Size -->
                <div class="p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
                  <div>
                    <label for="editor-font-size-slider" class="text-xs font-medium text-[var(--text-primary)]">
                      Ukuran Font Editor
                    </label>
                    <div class="text-[11px] text-[var(--text-muted)] mt-0.5">
                      Ukuran teks kode dalam piksel (11–24 px).
                    </div>
                  </div>
                  <div class="sm:col-span-2 flex items-center gap-3">
                    <input
                      id="editor-font-size-slider"
                      type="range"
                      min="11"
                      max="24"
                      step="1"
                      style="--range-pct: {(((settings.editor.fontSize || 14) - 11) / 13) * 100}%;"
                      bind:value={settings.editor.fontSize}
                      class="settings-range-slider flex-1 cursor-pointer"
                    />
                    <span
                      class="w-14 text-right font-mono text-xs px-2 py-1 rounded bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)]"
                    >
                      {settings.editor.fontSize || 14}px
                    </span>
                  </div>
                </div>

                <!-- Line Numbers -->
                <div class="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <label for="editor-line-numbers" class="text-xs font-medium text-[var(--text-primary)]">
                      Nomor Baris (Line Numbers)
                    </label>
                    <div class="text-[11px] text-[var(--text-muted)] mt-0.5">
                      Mode tampilan angka pada gutter sebelah kiri editor.
                    </div>
                  </div>
                  <select
                    id="editor-line-numbers"
                    bind:value={settings.editor.lineNumbers}
                    class="px-3 py-1.5 text-xs rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)] shrink-0"
                  >
                    <option value="on">Aktif (Absolut)</option>
                    <option value="relative">Relatif terhadap Kursor</option>
                    <option value="off">Nonaktif</option>
                  </select>
                </div>

                <!-- Word Wrap -->
                <div class="p-4 flex items-center justify-between gap-4">
                  <div>
                    <div class="text-xs font-medium text-[var(--text-primary)]">Word Wrap</div>
                    <div class="text-[11px] text-[var(--text-muted)] mt-0.5">
                      Membungkus baris kode panjang secara otomatis agar tidak perlu scroll horizontal.
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings.editor.wordWrap === 'on'}
                    aria-label="Word Wrap"
                    onclick={() =>
                      (settings.editor.wordWrap = settings.editor.wordWrap === 'on' ? 'off' : 'on')}
                    class="w-9 h-5 rounded-full transition-colors p-0.5 shrink-0 {settings.editor.wordWrap === 'on'
                      ? 'bg-[var(--accent-blue)]'
                      : 'bg-[var(--border-color)]'}"
                  >
                    <span
                      class="block w-4 h-4 rounded-full bg-white shadow transition-transform {settings.editor.wordWrap === 'on'
                        ? 'translate-x-4'
                        : 'translate-x-0'}"
                    ></span>
                  </button>
                </div>

                <!-- Minimap -->
                <div class="p-4 flex items-center justify-between gap-4">
                  <div>
                    <div class="text-xs font-medium text-[var(--text-primary)]">Minimap Kode</div>
                    <div class="text-[11px] text-[var(--text-muted)] mt-0.5">
                      Tampilkan pratinjau mini struktur berkas kode di sisi kanan editor.
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={Boolean(settings.editor.minimap)}
                    aria-label="Minimap Kode"
                    onclick={() => (settings.editor.minimap = !settings.editor.minimap)}
                    class="w-9 h-5 rounded-full transition-colors p-0.5 shrink-0 {settings.editor.minimap
                      ? 'bg-[var(--accent-blue)]'
                      : 'bg-[var(--border-color)]'}"
                  >
                    <span
                      class="block w-4 h-4 rounded-full bg-white shadow transition-transform {settings.editor.minimap
                        ? 'translate-x-4'
                        : 'translate-x-0'}"
                    ></span>
                  </button>
                </div>

                <!-- Bracket Pair Colorization -->
                <div class="p-4 flex items-center justify-between gap-4">
                  <div>
                    <div class="text-xs font-medium text-[var(--text-primary)]">
                      Pewarnaan Pasangan Kurung (Bracket Pair)
                    </div>
                    <div class="text-[11px] text-[var(--text-muted)] mt-0.5">
                      Membedakan warna tiap level tanda kurung bersarang beserta garis bantu indentasi.
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings.editor.bracketPairColorization !== false}
                    aria-label="Pewarnaan Pasangan Kurung"
                    onclick={() =>
                      (settings.editor.bracketPairColorization =
                        settings.editor.bracketPairColorization === false)}
                    class="w-9 h-5 rounded-full transition-colors p-0.5 shrink-0 {settings.editor.bracketPairColorization !== false
                      ? 'bg-[var(--accent-blue)]'
                      : 'bg-[var(--border-color)]'}"
                  >
                    <span
                      class="block w-4 h-4 rounded-full bg-white shadow transition-transform {settings.editor.bracketPairColorization !== false
                        ? 'translate-x-4'
                        : 'translate-x-0'}"
                    ></span>
                  </button>
                </div>

                <!-- Render Whitespace -->
                <div class="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <label for="editor-render-whitespace" class="text-xs font-medium text-[var(--text-primary)]">
                      Tampilan Karakter Spasi (Whitespace)
                    </label>
                    <div class="text-[11px] text-[var(--text-muted)] mt-0.5">
                      Menampilkan penanda titik untuk spasi dan panah untuk tab pada kode.
                    </div>
                  </div>
                  <select
                    id="editor-render-whitespace"
                    bind:value={settings.editor.renderWhitespace}
                    class="px-3 py-1.5 text-xs rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)] shrink-0"
                  >
                    <option value="selection">Hanya Saat Diseleksi</option>
                    <option value="all">Selalu Tampilkan</option>
                    <option value="none">Sembunyikan</option>
                  </select>
                </div>

                <!-- Font Ligatures -->
                <div class="p-4 flex items-center justify-between gap-4">
                  <div>
                    <div class="text-xs font-medium text-[var(--text-primary)]">Font Ligatures</div>
                    <div class="text-[11px] text-[var(--text-muted)] mt-0.5">
                      Menggabungkan simbol operator seperti !=, ===, dan =&gt; jika font monospace mendukung ligatur.
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings.editor.fontLigatures !== false}
                    aria-label="Font Ligatures"
                    onclick={() =>
                      (settings.editor.fontLigatures = settings.editor.fontLigatures === false)}
                    class="w-9 h-5 rounded-full transition-colors p-0.5 shrink-0 {settings.editor.fontLigatures !== false
                      ? 'bg-[var(--accent-blue)]'
                      : 'bg-[var(--border-color)]'}"
                  >
                    <span
                      class="block w-4 h-4 rounded-full bg-white shadow transition-transform {settings.editor.fontLigatures !== false
                        ? 'translate-x-4'
                        : 'translate-x-0'}"
                    ></span>
                  </button>
                </div>
                </div>
              </div>
            {/if}
          {/if}

          <!-- =========================================================
               SECTION: EDITOR
          ========================================================== -->
          {#if (!searchQuery.trim() && activeTab === 'editor') || searchMatches?.editorSettings}
            {@const activeSaveMode = FILE_SAVE_MODE_OPTIONS.find((o) => o.id === (settings.general.fileSaveMode || 'onChange')) || FILE_SAVE_MODE_OPTIONS[0]}
            <div class="space-y-4">
              <div>
                <h2 class="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  Penyimpanan File
                </h2>
                <p class="text-xs text-[var(--text-muted)] mt-0.5">
                  Atur kapan perubahan pada file catatan disimpan ke disk.
                </p>
              </div>

              <div class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4">
                <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 items-start">
                  <div class="sm:col-span-2">
                    <label for="file-save-mode-combobox" class="text-xs font-medium text-[var(--text-primary)]">
                      Cara Menyimpan File
                    </label>
                    <p class="text-[11px] text-[var(--text-muted)] mt-0.5 leading-relaxed">
                      {activeSaveMode.description}
                    </p>
                  </div>
                  <div class="sm:col-span-1 flex sm:justify-end">
                    <select
                      id="file-save-mode-combobox"
                      value={settings.general.fileSaveMode || 'onChange'}
                      onchange={(e) => {
                        const mode = e.currentTarget.value
                        settings.general.fileSaveMode = mode
                        settings.general.autoSaveNotes = mode !== 'manual'
                      }}
                      class="w-full px-3 py-1.5 text-xs rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)]"
                    >
                      {#each FILE_SAVE_MODE_OPTIONS as opt (opt.id)}
                        <option value={opt.id}>{opt.label}</option>
                      {/each}
                    </select>
                  </div>
                </div>
              </div>
            </div>
          {/if}

          <!-- =========================================================
               SECTION: EDITOR KODE
          ========================================================== -->
          {#if (!searchQuery.trim() && activeTab === 'code-editor') || searchMatches?.codeEditorBehavior}
            <div class="space-y-4">
              <div class="flex items-start justify-between gap-3">
                <div>
                  <h2 class="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                    Perilaku Editor Kode
                  </h2>
                  <p class="text-xs text-[var(--text-muted)] mt-0.5">
                    Preferensi pengetikan, kursor, dan navigasi editor kode pada Latihan Coding.
                  </p>
                </div>
                <button
                  type="button"
                  onclick={resetCodeEditorBehaviorDefaults}
                  class="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors shrink-0"
                >
                  <RotateCcw class="w-3 h-3" />
                  <span>Reset Default</span>
                </button>
              </div>

              <div class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] divide-y divide-[var(--border-color)]/60">
                <!-- Cursor Smooth Caret Animation -->
                <div class="p-4 flex items-center justify-between gap-4">
                  <div>
                    <div class="text-xs font-medium text-[var(--text-primary)]">
                      Animasi Pergerakan Kursor
                    </div>
                    <div class="text-[11px] text-[var(--text-muted)] mt-0.5">
                      Mengaktifkan gerakan meluncur halus pada kursor saat berpindah posisi mengetik.
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings.editor.cursorSmoothCaretAnimation === true}
                    aria-label="Animasi Pergerakan Kursor"
                    onclick={() =>
                      (settings.editor.cursorSmoothCaretAnimation =
                        settings.editor.cursorSmoothCaretAnimation !== true)}
                    class="w-9 h-5 rounded-full transition-colors p-0.5 shrink-0 {settings.editor.cursorSmoothCaretAnimation === true
                      ? 'bg-[var(--accent-blue)]'
                      : 'bg-[var(--border-color)]'}"
                  >
                    <span
                      class="block w-4 h-4 rounded-full bg-white shadow transition-transform {settings.editor.cursorSmoothCaretAnimation === true
                        ? 'translate-x-4'
                        : 'translate-x-0'}"
                    ></span>
                  </button>
                </div>

                <!-- Tab Size -->
                <div class="p-4 flex items-center justify-between gap-4">
                  <div>
                    <div class="text-xs font-medium text-[var(--text-primary)]">Lebar Tab (Indentasi)</div>
                    <div class="text-[11px] text-[var(--text-muted)] mt-0.5">
                      Jumlah spasi per level indentasi saat menekan tombol Tab.
                    </div>
                  </div>
                  <div class="inline-flex items-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] p-0.5 shrink-0">
                    {#each [2, 4] as size (size)}
                      <button
                        type="button"
                        onclick={() => (settings.editor.tabSize = size)}
                        class="px-3 py-1 rounded-md text-xs font-mono transition-colors {Number(settings.editor.tabSize) === size
                          ? 'bg-[var(--accent-blue)] text-[#21252B] font-semibold'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}"
                      >
                        {size} spasi
                      </button>
                    {/each}
                  </div>
                </div>

                <!-- Auto Closing Brackets -->
                <div class="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <label for="editor-auto-closing-brackets" class="text-xs font-medium text-[var(--text-primary)]">
                      Penutup Kurung Otomatis
                    </label>
                    <div class="text-[11px] text-[var(--text-muted)] mt-0.5">
                      Menyisipkan pasangan kurung atau tanda kutip secara otomatis saat mengetik.
                    </div>
                  </div>
                  <select
                    id="editor-auto-closing-brackets"
                    bind:value={settings.editor.autoClosingBrackets}
                    class="px-3 py-1.5 text-xs rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)] shrink-0"
                  >
                    <option value="always">Selalu Aktif</option>
                    <option value="languageDefined">Sesuai Bahasa</option>
                    <option value="never">Nonaktif</option>
                  </select>
                </div>

                <!-- Smooth Scrolling -->
                <div class="p-4 flex items-center justify-between gap-4">
                  <div>
                    <div class="text-xs font-medium text-[var(--text-primary)]">Smooth Scrolling</div>
                    <div class="text-[11px] text-[var(--text-muted)] mt-0.5">
                      Memberikan animasi gulir yang halus saat menggulir dokumen kode.
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings.editor.smoothScrolling !== false}
                    aria-label="Smooth Scrolling"
                    onclick={() =>
                      (settings.editor.smoothScrolling = settings.editor.smoothScrolling === false)}
                    class="w-9 h-5 rounded-full transition-colors p-0.5 shrink-0 {settings.editor.smoothScrolling !== false
                      ? 'bg-[var(--accent-blue)]'
                      : 'bg-[var(--border-color)]'}"
                  >
                    <span
                      class="block w-4 h-4 rounded-full bg-white shadow transition-transform {settings.editor.smoothScrolling !== false
                        ? 'translate-x-4'
                        : 'translate-x-0'}"
                    ></span>
                  </button>
                </div>

              </div>
            </div>
          {/if}

          <!-- =========================================================
               SECTION: HOTKEYS (Pintasan)
          ========================================================== -->
          {#if (!searchQuery.trim() && activeTab === 'hotkeys') || searchMatches?.hotkeys}
            <div class="space-y-4">
              <!-- Search Filter & Press-to-Filter Bar -->
              <div class="space-y-3">
                <div
                  class="flex items-center gap-2 rounded-lg border px-3 py-1.5 bg-[var(--bg-secondary)] transition-colors {isFilterByHotkeyActive
                    ? 'border-[var(--accent-blue)]'
                    : 'border-[var(--border-color)] focus-within:border-[var(--accent-blue)]'}"
                >
                  <Search class="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                  {#if hotkeyFilterCombo}
                    <span
                      class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[var(--accent-blue)]/15 border border-[var(--accent-blue)]/35 text-[11px] font-mono text-[var(--accent-blue)] shrink-0"
                    >
                      <span>{hotkeyFilterCombo}</span>
                      <button
                        type="button"
                        onclick={() => (hotkeyFilterCombo = '')}
                        aria-label="Hapus filter pintasan"
                        class="hover:text-[var(--text-primary)]"
                      >
                        <X class="w-3 h-3" />
                      </button>
                    </span>
                  {/if}
                  <input
                    bind:this={hotkeyFilterInputEl}
                    type="text"
                    bind:value={hotkeyFilterQuery}
                    placeholder={isFilterByHotkeyActive
                      ? 'Tekan kombinasi tombol pintasan untuk memfilter...'
                      : 'Filter...'}
                    class="flex-1 min-w-0 bg-transparent text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                  />
                  {#if hotkeyFilterQuery}
                    <button
                      type="button"
                      onclick={() => (hotkeyFilterQuery = '')}
                      aria-label="Bersihkan filter teks"
                      class="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    >
                      <X class="w-3.5 h-3.5" />
                    </button>
                  {/if}
                  <button
                    type="button"
                    onclick={toggleFilterByHotkeyMode}
                    title={isFilterByHotkeyActive
                      ? 'Matikan filter dengan tombol pintasan'
                      : 'Filter berdasarkan kombinasi tombol pintasan'}
                    aria-label="Filter berdasarkan pintasan"
                    aria-pressed={isFilterByHotkeyActive}
                    class="p-1 rounded-md transition-colors shrink-0 {isFilterByHotkeyActive
                      ? 'bg-[var(--accent-blue)] text-[#21252B]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'}"
                  >
                    <Keyboard class="w-4 h-4" />
                  </button>
                </div>

                <!-- Filter Pills & Reset -->
                <div class="flex items-center justify-between gap-3 flex-wrap">
                  <div class="flex items-center gap-1.5 flex-wrap">
                    {#each [
                      { id: 'all', label: 'Semua' },
                      { id: 'assigned', label: 'Terpasang' },
                      { id: 'custom', label: 'Ditetapkan oleh saya' },
                      { id: 'unassigned', label: 'Belum dipasang' }
                    ] as filterTab (filterTab.id)}
                      <button
                        type="button"
                        onclick={() => (hotkeyFilterMode = filterTab.id)}
                        class="px-3 py-1 rounded-full text-[11px] font-medium transition-colors {hotkeyFilterMode === filterTab.id
                          ? 'bg-[var(--accent-blue)] text-[#21252B]'
                          : 'border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'}"
                      >
                        {filterTab.label}
                      </button>
                    {/each}
                  </div>

                  {#if hasCustomHotkeys}
                    <button
                      type="button"
                      onclick={resetAllHotkeys}
                      class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
                    >
                      <RotateCcw class="w-3 h-3" />
                      <span>Reset Semua</span>
                    </button>
                  {/if}
                </div>
              </div>

              <!-- Daftar Aksi & Pintasan -->
              <div class="divide-y divide-[var(--border-color)]/60 border-t border-b border-[var(--border-color)]/60">
                {#if filteredHotkeyActions.length === 0}
                  <div class="py-8 text-center text-xs text-[var(--text-muted)]">
                    Tidak ada aksi pintasan yang cocok dengan filter saat ini.
                  </div>
                {:else}
                  {#each filteredHotkeyActions as action (action.id)}
                    {@const combo = normalizeHotkeyCombo(settings.hotkeys?.[action.id] ?? action.defaultCombo)}
                    {@const isDefault = combo === normalizeHotkeyCombo(action.defaultCombo)}
                    {@const isCapturing = capturingActionId === action.id}
                    {@const isConflict = Boolean(combo) && (hotkeyCounts[combo] || 0) > 1}
                    <div class="py-2.5 px-1 flex items-center justify-between gap-4 hover:bg-[var(--bg-surface)]/45 transition-colors">
                      <div class="min-w-0 flex items-center gap-2">
                        <span class="text-xs font-medium text-[var(--text-primary)] truncate">
                          {action.label}
                        </span>
                        {#if isConflict}
                          <span
                            class="text-[10px] px-1.5 py-0.5 rounded bg-[var(--accent-red)]/15 text-[var(--accent-red)] border border-[var(--accent-red)]/30 shrink-0"
                          >
                            Bentrok
                          </span>
                        {/if}
                      </div>

                      <div class="flex items-center gap-2 shrink-0">
                        {#if isCapturing}
                          <button
                            type="button"
                            onclick={() => (capturingActionId = null)}
                            class="px-2.5 py-1 rounded-md border border-[var(--accent-blue)] bg-[var(--accent-blue)]/15 text-[11px] font-mono text-[var(--accent-blue)] animate-pulse"
                            title="Tekan kombinasi tombol atau Esc untuk batal"
                          >
                            Tekan pintasan...
                          </button>
                        {:else if combo}
                          <div
                            class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-mono {isConflict
                              ? 'border-[var(--accent-red)]/60 bg-[var(--accent-red)]/12 text-[var(--accent-red)]'
                              : 'border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)]'}"
                          >
                            <span>{combo}</span>
                            <button
                              type="button"
                              onclick={() => clearHotkeyCombo(action.id)}
                              title="Hapus pintasan"
                              aria-label="Hapus pintasan {action.label}"
                              class="text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
                            >
                              <X class="w-3 h-3" />
                            </button>
                          </div>
                        {:else}
                          <span
                            class="inline-flex items-center px-2.5 py-1 rounded-md border border-[var(--border-color)]/70 bg-[var(--bg-secondary)] text-[11px] font-mono text-[var(--text-muted)]"
                          >
                            Kosong
                          </span>
                        {/if}

                        {#if !isDefault}
                          <button
                            type="button"
                            onclick={() => resetSingleHotkey(action)}
                            title="Kembalikan ke bawaan"
                            aria-label="Kembalikan pintasan {action.label}"
                            class="w-6 h-6 rounded-full border border-[var(--border-color)] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                          >
                            <RotateCcw class="w-3 h-3" />
                          </button>
                        {/if}

                        <button
                          type="button"
                          onclick={() => startHotkeyCapture(action.id)}
                          title={isCapturing ? 'Batalkan perekaman pintasan' : 'Atur pintasan baru'}
                          aria-label="Atur pintasan {action.label}"
                          class="w-6 h-6 rounded-full border flex items-center justify-center transition-colors {isCapturing
                            ? 'border-[var(--accent-blue)] bg-[var(--accent-blue)] text-[#21252B]'
                            : 'border-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--accent-blue)] hover:bg-[var(--bg-hover)]'}"
                        >
                          <Plus class="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  {/each}
                {/if}
              </div>
            </div>
          {/if}

          <!-- =========================================================
               SECTION: AI (General)
          ========================================================== -->
          {#if (!searchQuery.trim() && activeTab === 'ai') || searchMatches?.aiGeneral}
              <div class="space-y-3">
                <div>
                  <h2 class="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                    Umum
                  </h2>
                  <p class="text-xs text-[var(--text-muted)] mt-0.5">
                    Atur posisi tombol akses Chat AI dan Thread pada bilah samping serta panel yang terbuka saat membuka workspace.
                  </p>
                </div>

                <div
                  class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] divide-y divide-[var(--border-color)]/60"
                >
                  <!-- Posisi Tombol Akses Chat AI -->
                  <div class="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <label for="ai-chat-pos-combobox" class="text-xs font-medium text-[var(--text-primary)]">
                        Posisi Tombol Akses Chat AI
                      </label>
                      <div class="text-[11px] text-[var(--text-muted)] mt-0.5">
                        Pilih bilah sisi kiri atau kanan untuk menampilkan tombol akses Chat AI.
                      </div>
                    </div>
                    <select
                      id="ai-chat-pos-combobox"
                      bind:value={settings.ai.chatButtonPosition}
                      class="px-3 py-1.5 text-xs rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)] shrink-0"
                    >
                      <option value="left">Kiri</option>
                      <option value="right">Kanan</option>
                    </select>
                  </div>

                  <!-- Posisi Tombol Akses Thread -->
                  <div class="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <label for="ai-thread-pos-combobox" class="text-xs font-medium text-[var(--text-primary)]">
                        Posisi Tombol Akses Thread
                      </label>
                      <div class="text-[11px] text-[var(--text-muted)] mt-0.5">
                        Pilih bilah sisi kiri atau kanan untuk menampilkan tombol akses daftar Thread.
                      </div>
                    </div>
                    <select
                      id="ai-thread-pos-combobox"
                      bind:value={settings.ai.threadButtonPosition}
                      class="px-3 py-1.5 text-xs rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)] shrink-0"
                    >
                      <option value="left">Kiri</option>
                      <option value="right">Kanan</option>
                    </select>
                  </div>

                  <!-- Buka Chat AI Secara Default -->
                  <div class="p-4 flex items-center justify-between gap-4">
                    <div>
                      <div class="text-xs font-medium text-[var(--text-primary)]">
                        Buka Chat AI Secara Default
                      </div>
                      <div class="text-[11px] text-[var(--text-muted)] mt-0.5">
                        Otomatis menampilkan panel Chat AI ketika membuka workspace.
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={settings.ai.openChatByDefault}
                      aria-label="Buka Chat AI Secara Default"
                      onclick={() =>
                        (settings.ai.openChatByDefault = !settings.ai.openChatByDefault)}
                      class="w-9 h-5 rounded-full transition-colors p-0.5 shrink-0 {settings.ai.openChatByDefault
                        ? 'bg-[var(--accent-blue)]'
                        : 'bg-[var(--border-color)]'}"
                    >
                      <span
                        class="block w-4 h-4 rounded-full bg-white shadow transition-transform {settings.ai.openChatByDefault
                          ? 'translate-x-4'
                          : 'translate-x-0'}"
                      ></span>
                    </button>
                  </div>

                  <!-- Buka Thread Secara Default -->
                  <div class="p-4 flex items-center justify-between gap-4">
                    <div>
                      <div class="text-xs font-medium text-[var(--text-primary)]">
                        Buka Thread Secara Default
                      </div>
                      <div class="text-[11px] text-[var(--text-muted)] mt-0.5">
                        Otomatis menampilkan panel daftar Thread ketika membuka workspace.
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={settings.ai.openThreadByDefault}
                      aria-label="Buka Thread Secara Default"
                      onclick={() =>
                        (settings.ai.openThreadByDefault = !settings.ai.openThreadByDefault)}
                      class="w-9 h-5 rounded-full transition-colors p-0.5 shrink-0 {settings.ai.openThreadByDefault
                        ? 'bg-[var(--accent-blue)]'
                        : 'bg-[var(--border-color)]'}"
                    >
                      <span
                        class="block w-4 h-4 rounded-full bg-white shadow transition-transform {settings.ai.openThreadByDefault
                          ? 'translate-x-4'
                          : 'translate-x-0'}"
                      ></span>
                    </button>
                  </div>
                </div>
              </div>
          {/if}

          <!-- =========================================================
               SECTION: PROVIDER LLM
          ========================================================== -->
          {#if (!searchQuery.trim() && activeTab === 'llm-providers') || searchMatches?.aiProviders}
              <div class="space-y-3">
                <div class="flex items-start justify-between gap-2">
                  <div>
                    <h2 class="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                      Provider LLM
                    </h2>
                    <p class="text-xs text-[var(--text-muted)] mt-0.5">
                      Konfigurasi model provider cloud maupun mesin inferensi lokal.
                    </p>
                  </div>
                  <span
                    class="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-md bg-[var(--accent-green)]/10 text-[var(--accent-green)] border border-[var(--accent-green)]/25 shrink-0"
                  >
                    <ShieldCheck class="w-3 h-3" />
                    Terenkripsi Lokal
                  </span>
                </div>

                <!-- Cloud Providers -->
                <div class="space-y-2.5">
                  {#each CLOUD_PROVIDERS as provider (provider.id)}
                    {@const provCfg = settings.ai.providers[provider.id]}
                    {@const cred = credentials[provider.id]}
                    <div
                      class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 space-y-3"
                    >
                      <div class="flex items-center justify-between gap-3">
                        <div class="flex items-center gap-2.5 min-w-0">
                          <div
                            class="w-7 h-7 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-color)] flex items-center justify-center shrink-0"
                          >
                            <KeyRound class="w-3.5 h-3.5 text-[var(--accent-blue)]" />
                          </div>
                          <div class="min-w-0">
                            <div class="flex items-center gap-2">
                              <span class="text-xs font-semibold text-[var(--text-primary)]">
                                {provider.name}
                              </span>
                              {#if cred?.configured}
                                <span
                                  class="text-[10px] px-1.5 py-0.5 rounded bg-[var(--accent-green)]/15 text-[var(--accent-green)] font-medium"
                                >
                                  Terkonfigurasi
                                </span>
                              {:else}
                                <span
                                  class="text-[10px] px-1.5 py-0.5 rounded bg-[var(--bg-primary)] text-[var(--text-muted)]"
                                >
                                  Belum ada kunci
                                </span>
                              {/if}
                            </div>
                            <div class="text-[11px] text-[var(--text-muted)]">
                              {provider.subtitle}
                            </div>
                          </div>
                        </div>

                        <div class="flex items-center gap-2.5 shrink-0">
                          <button
                            type="button"
                            role="switch"
                            aria-checked={provCfg.enabled}
                            aria-label={`Aktifkan ${provider.name}`}
                            onclick={() =>
                              (settings.ai.providers[provider.id].enabled = !provCfg.enabled)}
                            class="w-9 h-5 rounded-full transition-colors p-0.5 {provCfg.enabled
                              ? 'bg-[var(--accent-blue)]'
                              : 'bg-[var(--border-color)]'}"
                          >
                            <span
                              class="block w-4 h-4 rounded-full bg-white shadow transition-transform {provCfg.enabled
                                ? 'translate-x-4'
                                : 'translate-x-0'}"
                            ></span>
                          </button>
                        </div>
                      </div>

                      <!-- Model Name Text Input & Valid Model Reference Link -->
                      <div class="space-y-1">
                        <div class="flex items-center justify-between gap-2">
                          <label
                            for={`model-${provider.id}`}
                            class="text-[10px] font-medium text-[var(--text-muted)]"
                          >
                            Nama Model
                          </label>
                          <button
                            type="button"
                            onclick={() => openExternalUrl(provider.modelsUrl)}
                            title={`${provider.modelsLinkLabel} (${provider.modelsUrl})`}
                            class="inline-flex items-center gap-1 text-[10px] text-[var(--accent-blue)] hover:underline focus:outline-none"
                          >
                            <span>Lihat daftar model valid</span>
                            <ExternalLink class="w-2.5 h-2.5" />
                          </button>
                        </div>
                        <input
                          id={`model-${provider.id}`}
                          type="text"
                          bind:value={settings.ai.providers[provider.id].defaultModel}
                          placeholder={provider.modelPlaceholder}
                          aria-label={`Nama model ${provider.name}`}
                          class="w-full px-3 py-1.5 text-xs font-mono rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] placeholder:font-sans placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)]"
                        />
                      </div>

                      <!-- API Key Input Row -->
                      <div class="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
                        <div class="relative flex-1">
                          <input
                            type={showApiKey[provider.id] ? 'text' : 'password'}
                            bind:value={apiKeyInputs[provider.id]}
                            placeholder={cred?.configured
                              ? `Tersimpan (${cred.masked}) — masukkan kunci baru untuk mengganti`
                              : `Masukkan API Key ${provider.name} (${provider.placeholder})`}
                            class="w-full pl-3 pr-8 py-1.5 text-xs font-mono rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] placeholder:font-sans placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)]"
                          />
                          <button
                            type="button"
                            onclick={() => (showApiKey[provider.id] = !showApiKey[provider.id])}
                            aria-label="Tampilkan atau sembunyikan API key"
                            class="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                          >
                            {#if showApiKey[provider.id]}
                              <EyeOff class="w-3.5 h-3.5" />
                            {:else}
                              <Eye class="w-3.5 h-3.5" />
                            {/if}
                          </button>
                        </div>

                        <div class="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={!apiKeyInputs[provider.id]?.trim() || savingKeyProvider === provider.id}
                            onclick={() => handleSaveProviderKey(provider.id)}
                            class="px-3 py-1.5 rounded-lg text-xs font-medium bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-40 transition-colors"
                          >
                            {savingKeyProvider === provider.id ? 'Menyimpan...' : 'Simpan Kunci'}
                          </button>
                          {#if cred?.configured}
                            <button
                              type="button"
                              disabled={savingKeyProvider === provider.id}
                              onclick={() => handleClearProviderKey(provider.id)}
                              title="Hapus kunci tersimpan"
                              class="px-2.5 py-1.5 rounded-lg text-xs border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--accent-red)] hover:bg-[var(--accent-red)]/10 transition-colors"
                            >
                              Hapus
                            </button>
                          {/if}
                        </div>
                      </div>
                    </div>
                  {/each}
                </div>

                <!-- Local AI Providers (Ollama & llama.cpp) -->
                <div class="space-y-2.5 pt-1">
                  {#each [
                    {
                      id: 'ollama',
                      title: 'Ollama (AI Lokal)',
                      subtitle: 'Jalankan model open-weights secara luring melalui layanan Ollama lokal'
                    },
                    {
                      id: 'llamaCpp',
                      title: 'llama.cpp / llama.app',
                      subtitle: 'Server inferensi lokal berkinerja tinggi dengan endpoint kompatibel OpenAI'
                    }
                  ] as localProv (localProv.id)}
                    {@const cfg = settings.ai.providers[localProv.id]}
                    {@const testInfo = localTestStatus[localProv.id]}
                    <div
                      class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 space-y-3"
                    >
                      <div class="flex items-center justify-between gap-3">
                        <div class="flex items-center gap-2.5 min-w-0">
                          <div
                            class="w-7 h-7 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-color)] flex items-center justify-center shrink-0"
                          >
                            {#if localProv.id === 'ollama'}
                              <Server class="w-3.5 h-3.5 text-[var(--accent-cyan)]" />
                            {:else}
                              <Cpu class="w-3.5 h-3.5 text-[var(--accent-purple)]" />
                            {/if}
                          </div>
                          <div class="min-w-0">
                            <div class="text-xs font-semibold text-[var(--text-primary)]">
                              {localProv.title}
                            </div>
                            <div class="text-[11px] text-[var(--text-muted)]">
                              {localProv.subtitle}
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          role="switch"
                          aria-checked={cfg.enabled}
                          aria-label={`Aktifkan ${localProv.title}`}
                          onclick={() =>
                            (settings.ai.providers[localProv.id].enabled = !cfg.enabled)}
                          class="w-9 h-5 rounded-full transition-colors p-0.5 shrink-0 {cfg.enabled
                            ? 'bg-[var(--accent-blue)]'
                            : 'bg-[var(--border-color)]'}"
                        >
                          <span
                            class="block w-4 h-4 rounded-full bg-white shadow transition-transform {cfg.enabled
                              ? 'translate-x-4'
                              : 'translate-x-0'}"
                          ></span>
                        </button>
                      </div>

                      <div class="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                        <div class="sm:col-span-6">
                          <label
                            for={`url-${localProv.id}`}
                            class="block text-[10px] font-medium text-[var(--text-muted)] mb-1"
                          >
                            Endpoint URL
                          </label>
                          <input
                            id={`url-${localProv.id}`}
                            type="text"
                            bind:value={settings.ai.providers[localProv.id].baseUrl}
                            class="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)]"
                          />
                        </div>
                        <div class="sm:col-span-4">
                          <div class="flex items-center justify-between gap-1.5 mb-1">
                            <label
                              for={`model-${localProv.id}`}
                              class="text-[10px] font-medium text-[var(--text-muted)]"
                            >
                              Nama Model
                            </label>
                            {#if localProv.id === 'ollama'}
                              <button
                                type="button"
                                onclick={() => openExternalUrl('https://ollama.com/library')}
                                title="Daftar model Ollama (https://ollama.com/library)"
                                class="inline-flex items-center gap-1 text-[10px] text-[var(--accent-blue)] hover:underline focus:outline-none shrink-0"
                              >
                                <span>Daftar model</span>
                                <ExternalLink class="w-2.5 h-2.5" />
                              </button>
                            {/if}
                          </div>
                          <input
                            id={`model-${localProv.id}`}
                            type="text"
                            bind:value={settings.ai.providers[localProv.id].defaultModel}
                            class="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)]"
                          />
                        </div>
                        <div class="sm:col-span-2 sm:self-end">
                          <button
                            type="button"
                            disabled={testInfo.testing}
                            onclick={() => handleTestLocalProvider(localProv.id)}
                            class="w-full px-2.5 py-1.5 rounded-lg text-xs font-medium border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-50 transition-colors"
                          >
                            {testInfo.testing ? 'Menguji...' : 'Uji'}
                          </button>
                        </div>
                      </div>

                      {#if testInfo.result}
                        <div
                          class="rounded-lg px-3 py-2 text-[11px] flex flex-col gap-1.5 border {testInfo.result.ok
                            ? 'bg-[var(--accent-green)]/10 border-[var(--accent-green)]/30 text-[var(--accent-green)]'
                            : 'bg-[var(--accent-red)]/10 border-[var(--accent-red)]/30 text-[var(--accent-red)]'}"
                        >
                          <div class="flex items-center gap-1.5">
                            {#if testInfo.result.ok}
                              <CheckCircle2 class="w-3.5 h-3.5 shrink-0" />
                            {:else}
                              <AlertCircle class="w-3.5 h-3.5 shrink-0" />
                            {/if}
                            <span>{testInfo.result.message}</span>
                          </div>
                          {#if testInfo.result.models?.length > 0}
                            <div class="flex flex-wrap gap-1.5 pl-5">
                              {#each testInfo.result.models.slice(0, 6) as detectedModel}
                                <button
                                  type="button"
                                  onclick={() => {
                                    settings.ai.providers[localProv.id].defaultModel = detectedModel
                                  }}
                                  class="px-2 py-0.5 rounded font-mono text-[10px] bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] hover:border-[var(--accent-blue)]"
                                >
                                  {detectedModel}
                                </button>
                              {/each}
                            </div>
                          {/if}
                        </div>
                      {/if}
                    </div>
                  {/each}
                </div>
              </div>
          {/if}

          <!-- =========================================================
               SECTION: AGEN EKSTERNAL (Terinstal)
          ========================================================== -->
          {#if (!searchQuery.trim() && activeTab === 'external-agents') || searchMatches?.aiAcp}
            <ExternalAgentsSettingsSection
              bind:registryUrl={settings.ai.acp.registryUrl}
              activeAgentId={settings.ai.acp.activeAgentId || null}
              {workspacePath}
              onFeedback={showApplyFeedback}
              onActiveAgentChange={(nextId) => syncActiveAcpAgentFromExternal(nextId)}
              onInstalledChange={(list) => {
                acpInstalledAgents = Array.isArray(list) ? list : []
              }}
            />
          {/if}

          <!-- =========================================================
               SECTION: SKILLS
          ========================================================== -->
          {#if (!searchQuery.trim() && activeTab === 'skills') || searchMatches?.aiSkills}
              <div class="space-y-3">
                <div class="flex items-center justify-between gap-2">
                  <div>
                    <h2 class="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                      Skills
                    </h2>
                    <p class="text-xs text-[var(--text-muted)] mt-0.5">
                      Atur skill dan pedoman modular yang membekali kemampuan asisten AI. Klik ubah atau Tambah Skill untuk mengedit di tab utama.
                    </p>
                  </div>
                  {#if workspacePath}
                    <button
                      type="button"
                      onclick={startCreateSkill}
                      class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors shrink-0"
                    >
                      <Plus class="w-3.5 h-3.5 text-[var(--accent-blue)]" />
                      <span>Tambah Skill</span>
                    </button>
                  {/if}
                </div>

                {#if !workspacePath}
                  <div
                    class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 text-center text-xs text-[var(--text-muted)]"
                  >
                    Buka sebuah workspace terlebih dahulu untuk melihat dan mengatur daftar skill.
                  </div>
                {:else if skills.length === 0}
                  <div
                    class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 text-center text-xs text-[var(--text-muted)]"
                  >
                    Belum ada skill terdaftar pada workspace ini. Klik "Tambah Skill" untuk membuat pedoman baru.
                  </div>
                {:else}
                  <div class="space-y-2.5">
                    {#each skills as skill (skill.id)}
                      <div
                        class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-3.5 flex items-start justify-between gap-3"
                      >
                        <div class="min-w-0 space-y-1.5">
                          <div class="flex items-center gap-2 flex-wrap">
                            <span class="text-xs font-mono font-semibold text-[var(--text-primary)]">
                              {skill.name}
                            </span>
                            <span
                              class="text-[10px] px-1.5 py-0.5 rounded font-medium {skill.enabled
                                ? 'bg-[var(--accent-green)]/15 text-[var(--accent-green)]'
                                : 'bg-[var(--bg-primary)] text-[var(--text-muted)]'}"
                            >
                              {skill.enabled ? 'Aktif' : 'Nonaktif'}
                            </span>
                          </div>
                          {#if skill.description}
                            <p class="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                              {skill.description}
                            </p>
                          {/if}
                          <div class="flex flex-wrap items-center gap-1.5 pt-0.5">
                            {#each skill.agents || [] as agentId}
                              <span
                                class="text-[10px] px-1.5 py-0.5 rounded bg-[var(--accent-purple)]/12 text-[var(--accent-purple)] border border-[var(--accent-purple)]/25"
                              >
                                {getAgentLabel(agentId)}
                              </span>
                            {/each}
                          </div>
                        </div>

                        <div class="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onclick={() => startEditSkill(skill)}
                            title="Ubah skill"
                            aria-label={`Ubah skill ${skill.name}`}
                            class="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                          >
                            <Pencil class="w-3.5 h-3.5" />
                          </button>
                          {#if !skill.isBuiltIn}
                            <button
                              type="button"
                              onclick={() => handleDeleteSkill(skill)}
                              title="Hapus skill"
                              aria-label={`Hapus skill ${skill.name}`}
                              class="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--accent-red)] hover:bg-[var(--accent-red)]/10 transition-colors"
                            >
                              <Trash2 class="w-3.5 h-3.5" />
                            </button>
                          {/if}
                          <button
                            type="button"
                            role="switch"
                            aria-checked={skill.enabled}
                            aria-label={`Aktifkan skill ${skill.name}`}
                            onclick={() => handleToggleSkill(skill)}
                            class="ml-1 w-9 h-5 rounded-full transition-colors p-0.5 {skill.enabled
                              ? 'bg-[var(--accent-blue)]'
                              : 'bg-[var(--border-color)]'}"
                          >
                            <span
                              class="block w-4 h-4 rounded-full bg-white shadow transition-transform {skill.enabled
                                ? 'translate-x-4'
                                : 'translate-x-0'}"
                            ></span>
                          </button>
                        </div>
                      </div>
                    {/each}
                  </div>
                {/if}
              </div>
          {/if}
        {/if}
      </div>


    </section>
  </div>
</div>

<style>
  .settings-range-slider {
    -webkit-appearance: none;
    appearance: none;
    height: 6px;
    border-radius: 9999px;
    border: 1px solid var(--border-color);
    background: linear-gradient(
      to right,
      var(--accent-blue) 0%,
      var(--accent-blue) var(--range-pct, 28.57%),
      var(--bg-primary) var(--range-pct, 28.57%),
      var(--bg-primary) 100%
    );
  }

  .settings-range-slider::-webkit-slider-thumb {
    -webkit-appearance: none;
    appearance: none;
    width: 14px;
    height: 14px;
    border-radius: 9999px;
    background: var(--accent-blue);
    border: 2px solid var(--bg-surface);
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.35);
    cursor: pointer;
    transition: transform 0.12s ease;
  }

  .settings-range-slider::-webkit-slider-thumb:hover {
    transform: scale(1.12);
  }

  .settings-range-slider:focus-visible::-webkit-slider-thumb {
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent-blue) 30%, transparent);
  }
</style>

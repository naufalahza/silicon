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
    BookOpen,
    Compass,
    Code2,
    ClipboardCheck,
    Settings,
    Plug,
    Layers,
    ChevronDown
  } from 'lucide-svelte'
  import ExternalAgentsSettingsSection from './lib/components/ExternalAgentsSettingsSection.svelte'

  const NAV_TABS = [
    { id: 'general', label: 'General', icon: SlidersHorizontal, subtitle: 'Umum & Workspace' },
    { id: 'appearance', label: 'Appearance', icon: Palette, subtitle: 'Tema & Tipografi' },
    {
      id: 'ai',
      label: 'AI',
      icon: Sparkles,
      subtitle: 'Model Default & Per-Aspek',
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

  const BASE_CLOUD_MODELS = [
    'Gemini 4 Neon',
    'Gemini 4 Argon',
    'Gemini 4 Hydrogen',
    'Gemini 3.8 Flash',
    'Claude Opus 5.5',
    'Claude Sonnet 5.5'
  ]

  const THINKING_LEVELS = ['Low', 'Medium', 'High']

  const AI_ASPECTS = [
    {
      id: 'teaching',
      label: 'Tutor & Kurikulum',
      description: 'Menyusun silabus, peta belajar, dan evaluasi pemahaman awal',
      icon: BookOpen
    },
    {
      id: 'research',
      label: 'Riset & Referensi',
      description: 'Menelusuri bacaan eksternal dan memvalidasi materi belajar',
      icon: Compass
    },
    {
      id: 'coding',
      label: 'Mentor Coding',
      description: 'Merancang latihan pemrograman, pengujian kode, dan bimbingan proyek',
      icon: Code2
    },
    {
      id: 'evaluation',
      label: 'Evaluator',
      description: 'Membuat soal latihan, memeriksa jawaban, dan menilai sesi blurting',
      icon: ClipboardCheck
    }
  ]

  const CLOUD_PROVIDERS = [
    {
      id: 'google',
      name: 'Google',
      subtitle: 'Gemini 4 & Gemini 3.8 Flash',
      placeholder: 'AIza...',
      models: ['Gemini 4 Neon', 'Gemini 4 Argon', 'Gemini 4 Hydrogen', 'Gemini 3.8 Flash']
    },
    {
      id: 'anthropic',
      name: 'Anthropic',
      subtitle: 'Claude Opus 5.5 & Claude Sonnet 5.5',
      placeholder: 'sk-ant-...',
      models: ['Claude Opus 5.5', 'Claude Sonnet 5.5']
    },
    {
      id: 'openai',
      name: 'OpenAI',
      subtitle: 'GPT-4o & seri penalaran o-series',
      placeholder: 'sk-...',
      models: ['GPT-4o', 'GPT-4.1', 'o3-mini']
    }
  ]

  const AGENT_ROLE_OPTIONS = [
    { id: 'TEACHING_AGENT', label: 'Tutor AI' },
    { id: 'RESEARCH_AGENT', label: 'Riset Referensi' },
    { id: 'CODING_AGENT', label: 'Mentor Coding' },
    { id: 'EVALUATION_AGENT', label: 'Evaluator' }
  ]

  const TOOL_ACCESS_OPTIONS = [
    { id: 'read_file', label: 'Baca File' },
    { id: 'write_file', label: 'Tulis File' },
    { id: 'web_search', label: 'Pencarian Web' },
    { id: 'execute_terminal_script', label: 'Eksekusi Terminal' },
    { id: 'create_streamlit_app', label: 'Simulasi Streamlit' }
  ]

  const initialParams =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams()
  const requestedTab = initialParams.get('tab')
  const startTab = ALLOWED_TABS.includes(requestedTab) ? requestedTab : 'general'

  // Active tab tetap dipertahankan selama interaksi; tidak pernah di-reset ke 'general' saat Apply/ubah nilai
  let activeTab = $state(startTab)
  let expandedMenus = $state({ ai: true })
  let searchQuery = $state('')
  let isMaximized = $state(false)
  let isLoading = $state(false)
  let isApplying = $state(false)
  let applyFeedback = $state(null) // { type: 'success' | 'error', text: string } | null

  let workspacePath = $state(initialParams.get('workspace') || '')
  let workspaceDisplayName = $state(initialParams.get('workspaceName') || '')
  let workspaceTemplateName = $state('')

  function createDefaultSettings() {
    return {
      general: {
        autoSaveNotes: true,
        confirmBeforeDelete: true,
        defaultWorkspaceView: 'graph',
        language: 'id'
      },
      appearance: {
        theme: 'atom-one-dark',
        fontSans: 'Roboto',
        fontMono: 'Cascadia Code',
        fontSize: 14,
        compactInlineMathHover: true,
        roadmapHoverEdgeMode: 'both'
      },
      ai: {
        defaultModel: 'Gemini 3.8 Flash',
        defaultThinkingLevel: 'Medium',
        usageLimitWarning: true,
        usageWarningThreshold: 80,
        aspectModels: {
          teaching: { model: 'Gemini 3.8 Flash', thinkingLevel: 'Medium' },
          research: { model: 'Gemini 4 Neon', thinkingLevel: 'High' },
          coding: { model: 'Claude Sonnet 5.5', thinkingLevel: 'Medium' },
          evaluation: { model: 'Gemini 4 Hydrogen', thinkingLevel: 'Medium' }
        },
        providers: {
          google: { enabled: true, defaultModel: 'Gemini 3.8 Flash' },
          anthropic: { enabled: false, defaultModel: 'Claude Sonnet 5.5' },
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
  let systemFonts = $state(['Roboto', 'Roboto Mono', 'Cascadia Code'])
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
  let detectedLocalModels = $state([])
  let acpInstalledAgents = $state([])
  let hasLoadedAiMetadata = $state(false)
  let isLoadingAiMetadata = $state(false)

  let availableModels = $derived.by(() => {
    const merged = [...BASE_CLOUD_MODELS]
    const seen = new Set(merged.map((m) => m.toLowerCase()))
    const appendIfNew = (name) => {
      const clean = String(name || '').trim()
      if (!clean) return
      const key = clean.toLowerCase()
      if (key.startsWith('acp:')) return
      if (!seen.has(key)) {
        seen.add(key)
        merged.push(clean)
      }
    }
    for (const lm of detectedLocalModels) appendIfNew(lm)
    appendIfNew(settings?.ai?.defaultModel)
    if (settings?.ai?.aspectModels) {
      for (const cfg of Object.values(settings.ai.aspectModels)) {
        appendIfNew(cfg?.model)
      }
    }
    return merged
  })

  // Skills state
  let skills = $state([])
  let editingSkill = $state(null)
  let skillError = $state('')
  let isSavingSkill = $state(false)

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
        'general',
        'simpan otomatis',
        'auto save',
        'konfirmasi hapus',
        'tampilan awal',
        'bahasa'
      ),
      appearanceTheme: match('appearance', 'tema', 'theme', 'dark', 'light', 'atom one', 'warna'),
      appearanceFont: match(
        'appearance',
        'font',
        'tipografi',
        'roboto',
        'cascadia',
        'monospace',
        'sans serif',
        'ukuran teks'
      ),
      appearanceMath: match(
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
      aiGeneral: match(
        'ai',
        'general',
        'model',
        'thinking',
        'tutor',
        'kurikulum',
        'riset',
        'coding',
        'evaluator',
        'limit',
        'kuota'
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
        'local'
      ),
      aiAcp:
        match('ai', 'acp', 'registry', 'agent', 'agen', 'eksternal', 'protocol', 'client', 'oauth', 'env', 'koneksi') ||
        acpInstalledAgents.some((a) => match(a.name, a.id, a.description)),
      aiSkills:
        match('ai', 'skill', 'skills', 'pseudocode', 'interactive-design') ||
        skills.some((s) => match(s.name, s.description))
    }
  })

  let hasAnySearchMatch = $derived(
    searchMatches ? Object.values(searchMatches).some(Boolean) : true
  )

  function getAgentLabel(agentId) {
    return AGENT_ROLE_OPTIONS.find((a) => a.id === agentId)?.label || agentId
  }

  function applyVisualSettings(nextAppearance) {
    if (typeof document === 'undefined' || !nextAppearance) return
    const isDark = nextAppearance.theme !== 'atom-one-light'
    document.documentElement.classList.toggle('dark', isDark)
    document.documentElement.style.setProperty(
      '--font-sans',
      `'${nextAppearance.fontSans || 'Roboto'}', 'Roboto', system-ui, -apple-system, sans-serif`
    )
    document.documentElement.style.setProperty(
      '--font-mono',
      `'${nextAppearance.fontMono || 'Cascadia Code'}', 'Roboto Mono', 'Cascadia Code', Consolas, monospace`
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
      const [aiDetailsRes, modelsRes, installedRes] = await Promise.allSettled([
        window.api?.settings?.loadAiDetails(workspacePath || null),
        window.api?.ai?.listModels(),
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
      if (modelsRes.status === 'fulfilled' && Array.isArray(modelsRes.value?.localModels)) {
        detectedLocalModels = modelsRes.value.localModels.map((m) => m.name)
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
      settings = {
        ...res.appSettings,
        appearance: {
          ...createDefaultSettings().appearance,
          ...(res.appSettings.appearance || {})
        },
        ai: {
          ...res.appSettings.ai,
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
      workspaceTemplateName = res?.workspaceSettings?.careerTemplateName || ''
      workspaceDisplayName = workspaceNameInput
    } else {
      workspaceNameInput = ''
      workspaceDescInput = ''
      workspaceTemplateName = ''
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
    settings.appearance.fontSans = 'Roboto'
    settings.appearance.fontMono = 'Cascadia Code'
    settings.appearance.fontSize = 14
    sansFontFilter = ''
    monoFontFilter = ''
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
        const mergedLocal = Array.from(new Set([...detectedLocalModels, ...res.models]))
        detectedLocalModels = mergedLocal
      }
    } catch (err) {
      localTestStatus[providerId] = {
        testing: false,
        result: { ok: false, models: [], message: err?.message || 'Gagal menguji koneksi lokal.' }
      }
    }
  }

  function startCreateSkill() {
    skillError = ''
    editingSkill = {
      isNew: true,
      id: '',
      name: '',
      description: '',
      enabled: true,
      agents: ['TEACHING_AGENT'],
      tools: ['read_file', 'write_file'],
      instructions:
        '# Pedoman Skill\n\nJelaskan aturan, gaya penjelasan, atau langkah kerja AI saat skill ini aktif.'
    }
  }

  function startEditSkill(skill) {
    skillError = ''
    editingSkill = {
      isNew: false,
      id: skill.id,
      name: skill.name,
      description: skill.description || '',
      enabled: skill.enabled !== false,
      agents: [...(skill.agents || ['TEACHING_AGENT'])],
      tools: [...(skill.tools || ['read_file'])],
      instructions: skill.instructions || ''
    }
  }

  function toggleArrayValue(arr, value) {
    if (arr.includes(value)) {
      return arr.length > 1 ? arr.filter((v) => v !== value) : arr
    }
    return [...arr, value]
  }

  async function handleSaveSkillForm(e) {
    e?.preventDefault()
    if (!workspacePath || !editingSkill) return
    const cleanName = (editingSkill.name || '').trim()
    if (!cleanName) {
      skillError = 'Nama skill wajib diisi.'
      return
    }
    isSavingSkill = true
    skillError = ''
    try {
      const updatedSkills = await window.api?.settings?.saveSkill({
        workspacePath,
        skill: $state.snapshot(editingSkill)
      })
      if (Array.isArray(updatedSkills)) {
        skills = updatedSkills
      }
      editingSkill = null
      showApplyFeedback('success', `Skill "${cleanName}" berhasil disimpan.`)
    } catch (err) {
      skillError = err?.message || 'Gagal menyimpan skill.'
    } finally {
      isSavingSkill = false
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
            if (['llm-providers', 'external-agents', 'skills'].includes(ctx.tab)) {
              expandedMenus = { ...expandedMenus, ai: true }
            }
          }
          if (pathChanged) {
            if (saveDebounceTimer) {
              clearTimeout(saveDebounceTimer)
              saveDebounceTimer = null
            }
            workspacePath = nextPath
            workspaceDisplayName = nextName
            editingSkill = null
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
    }
  })
</script>

<div
  class="h-screen w-screen flex flex-col bg-[var(--bg-primary)] text-[var(--text-primary)] font-sans select-none overflow-hidden"
>
  <!-- Top Window Titlebar (Separate Settings Window) -->
  <header
    class="h-8 w-full flex items-stretch justify-between pl-3 pr-0 bg-[var(--bg-secondary)] border-b border-[var(--border-color)] titlebar-drag shrink-0"
  >
    <div class="flex items-center gap-2 min-w-0">
      <Settings class="w-3.5 h-3.5 text-[var(--accent-blue)] shrink-0" />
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
                  if (hasChildren) {
                    expandedMenus = { ...expandedMenus, [tab.id]: true }
                  }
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
              Coba kata kunci lain seperti "tema", "font", "roadmap", "provider", "ollama", atau "skill".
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

                  {#if workspaceTemplateName}
                    <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 items-center pt-1 border-t border-[var(--border-color)]/60">
                      <span class="text-xs font-medium text-[var(--text-primary)]">
                        Jalur Belajar Karir
                      </span>
                      <div class="sm:col-span-2">
                        <span
                          class="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-medium bg-[var(--accent-blue)]/15 text-[var(--accent-blue)] border border-[var(--accent-blue)]/30"
                        >
                          {workspaceTemplateName}
                        </span>
                      </div>
                    </div>
                  {/if}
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
                    Perilaku penyimpanan catatan, konfirmasi tindakan, dan alur kerja harian.
                  </p>
                </div>

                <div
                  class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] divide-y divide-[var(--border-color)]/60"
                >
                  <!-- Auto Save -->
                  <div class="p-4 flex items-center justify-between gap-4">
                    <div>
                      <div class="text-xs font-medium text-[var(--text-primary)]">
                        Simpan Catatan Otomatis
                      </div>
                      <div class="text-[11px] text-[var(--text-muted)] mt-0.5">
                        Menyimpan perubahan catatan Markdown secara otomatis saat mengetik.
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={settings.general.autoSaveNotes}
                      aria-label="Simpan Catatan Otomatis"
                      onclick={() =>
                        (settings.general.autoSaveNotes = !settings.general.autoSaveNotes)}
                      class="w-9 h-5 rounded-full transition-colors p-0.5 shrink-0 {settings.general.autoSaveNotes
                        ? 'bg-[var(--accent-blue)]'
                        : 'bg-[var(--border-color)]'}"
                    >
                      <span
                        class="block w-4 h-4 rounded-full bg-white shadow transition-transform {settings.general.autoSaveNotes
                          ? 'translate-x-4'
                          : 'translate-x-0'}"
                      ></span>
                    </button>
                  </div>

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
          {#if (!searchQuery.trim() && activeTab === 'appearance') || searchMatches?.appearanceTheme || searchMatches?.appearanceFont || searchMatches?.appearanceMath || searchMatches?.appearanceRoadmap}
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
                        Default: Roboto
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
                        Default: Cascadia Code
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
                      style="font-family: '{settings.appearance.fontSans}', 'Roboto', sans-serif; font-size: {settings.appearance.fontSize}px;"
                    >
                      Pemahaman arsitektur perangkat lunak dibangun melalui catatan terstruktur dan uji mandiri.
                    </p>
                    <pre
                      class="text-xs px-2.5 py-2 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-color)]/70 text-[var(--accent-cyan)] overflow-x-auto"
                      style="font-family: '{settings.appearance.fontMono}', 'Cascadia Code', monospace;"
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
          {/if}

          <!-- =========================================================
               SECTION: AI (General)
          ========================================================== -->
          {#if (!searchQuery.trim() && activeTab === 'ai') || searchMatches?.aiGeneral}
              <div class="space-y-3">
                <div>
                  <h2 class="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                    General
                  </h2>
                  <p class="text-xs text-[var(--text-muted)] mt-0.5">
                    Pemilihan model AI default, konfigurasi per aspek pembelajaran, serta pemantauan kuota provider.
                  </p>
                </div>

                <div
                  class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] divide-y divide-[var(--border-color)]/60"
                >
                  <!-- Default Model & Thinking -->
                  <div class="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div class="text-xs font-medium text-[var(--text-primary)]">
                        Model & Penalaran Default
                      </div>
                      <div class="text-[11px] text-[var(--text-muted)] mt-0.5">
                        Digunakan pada bilah perintah cepat dan sesi tanya-jawab umum.
                      </div>
                    </div>
                    <div class="flex items-center gap-2 shrink-0">
                      <select
                        bind:value={settings.ai.defaultModel}
                        class="px-2.5 py-1.5 text-xs rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)]"
                      >
                        {#each availableModels as m}
                          <option value={m}>{m}</option>
                        {/each}
                      </select>
                      <select
                        bind:value={settings.ai.defaultThinkingLevel}
                        class="px-2.5 py-1.5 text-xs rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)]"
                      >
                        {#each THINKING_LEVELS as lvl}
                          <option value={lvl}>{lvl}</option>
                        {/each}
                      </select>
                    </div>
                  </div>

                  <!-- Per-Aspect Model Selection -->
                  <div class="p-4 space-y-3">
                    <div class="text-xs font-medium text-[var(--text-primary)]">
                      Pilihan Model per Aspek Penggunaan AI
                    </div>
                    <div class="space-y-2">
                      {#each AI_ASPECTS as aspect (aspect.id)}
                        {@const AspectIcon = aspect.icon}
                        <div
                          class="rounded-lg border border-[var(--border-color)]/70 bg-[var(--bg-primary)]/70 px-3 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                        >
                          <div class="flex items-start gap-2.5 min-w-0">
                            <AspectIcon class="w-4 h-4 text-[var(--accent-purple)] shrink-0 mt-0.5" />
                            <div class="min-w-0">
                              <div class="text-xs font-medium text-[var(--text-primary)]">
                                {aspect.label}
                              </div>
                              <div class="text-[11px] text-[var(--text-muted)] truncate">
                                {aspect.description}
                              </div>
                            </div>
                          </div>
                          <div class="flex items-center gap-1.5 shrink-0">
                            <select
                              bind:value={settings.ai.aspectModels[aspect.id].model}
                              aria-label={`Model untuk ${aspect.label}`}
                              class="px-2 py-1 text-[11px] rounded-md border border-[var(--border-color)] bg-[var(--bg-secondary)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)]"
                            >
                              {#each availableModels as m}
                                <option value={m}>{m}</option>
                              {/each}
                            </select>
                            <select
                              bind:value={settings.ai.aspectModels[aspect.id].thinkingLevel}
                              aria-label={`Thinking level untuk ${aspect.label}`}
                              class="px-2 py-1 text-[11px] rounded-md border border-[var(--border-color)] bg-[var(--bg-secondary)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)]"
                            >
                              {#each THINKING_LEVELS as lvl}
                                <option value={lvl}>{lvl}</option>
                              {/each}
                            </select>
                          </div>
                        </div>
                      {/each}
                    </div>
                  </div>

                  <!-- Usage Limit Warning -->
                  <div class="p-4 flex items-center justify-between gap-4">
                    <div>
                      <div class="text-xs font-medium text-[var(--text-primary)]">
                        Peringatan Limit Penggunaan Provider
                      </div>
                      <div class="text-[11px] text-[var(--text-muted)] mt-0.5">
                        Tampilkan peringatan dini saat mendekati batas kuota atau rate limit API.
                      </div>
                    </div>
                    <div class="flex items-center gap-3 shrink-0">
                      {#if settings.ai.usageLimitWarning}
                        <select
                          bind:value={settings.ai.usageWarningThreshold}
                          aria-label="Ambang batas peringatan kuota"
                          class="px-2 py-1 text-[11px] font-mono rounded-md border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--accent-yellow)] focus:outline-none focus:border-[var(--accent-blue)]"
                        >
                          <option value={70}>70%</option>
                          <option value={80}>80%</option>
                          <option value={90}>90%</option>
                        </select>
                      {/if}
                      <button
                        type="button"
                        role="switch"
                        aria-checked={settings.ai.usageLimitWarning}
                        aria-label="Peringatan Limit Penggunaan Provider"
                        onclick={() =>
                          (settings.ai.usageLimitWarning = !settings.ai.usageLimitWarning)}
                        class="w-9 h-5 rounded-full transition-colors p-0.5 {settings.ai.usageLimitWarning
                          ? 'bg-[var(--accent-blue)]'
                          : 'bg-[var(--border-color)]'}"
                      >
                        <span
                          class="block w-4 h-4 rounded-full bg-white shadow transition-transform {settings.ai.usageLimitWarning
                            ? 'translate-x-4'
                            : 'translate-x-0'}"
                        ></span>
                      </button>
                    </div>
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
                      LLM Provider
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
                          <select
                            bind:value={settings.ai.providers[provider.id].defaultModel}
                            aria-label={`Model default ${provider.name}`}
                            class="px-2 py-1 text-[11px] rounded-md border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)]"
                          >
                            {#each provider.models as m}
                              <option value={m}>{m}</option>
                            {/each}
                          </select>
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
                          <label
                            for={`model-${localProv.id}`}
                            class="block text-[10px] font-medium text-[var(--text-muted)] mb-1"
                          >
                            Nama Model
                          </label>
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
                      Atur skill dan pedoman modular yang membekali kemampuan asisten AI pada workspace ini.
                    </p>
                  </div>
                  {#if workspacePath && !editingSkill}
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
                {:else if editingSkill}
                  <!-- Skill Editor Form -->
                  <form
                    onsubmit={handleSaveSkillForm}
                    class="rounded-xl border border-[var(--accent-blue)]/50 bg-[var(--bg-surface)] p-4 space-y-4"
                  >
                    <div class="flex items-center justify-between">
                      <span class="text-xs font-semibold text-[var(--text-primary)]">
                        {editingSkill.isNew ? 'Buat Skill Baru' : `Ubah Skill: ${editingSkill.name}`}
                      </span>
                      <button
                        type="button"
                        onclick={() => (editingSkill = null)}
                        class="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      >
                        <X class="w-4 h-4" />
                      </button>
                    </div>

                    {#if skillError}
                      <div
                        class="p-2.5 rounded-lg bg-[var(--accent-red)]/15 border border-[var(--accent-red)]/35 text-xs text-[var(--accent-red)] flex items-center gap-2"
                      >
                        <AlertCircle class="w-3.5 h-3.5 shrink-0" />
                        <span>{skillError}</span>
                      </div>
                    {/if}

                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label for="skill-name" class="block text-[11px] font-medium text-[var(--text-primary)] mb-1">
                          Nama Skill
                        </label>
                        <input
                          id="skill-name"
                          type="text"
                          disabled={!editingSkill.isNew}
                          bind:value={editingSkill.name}
                          placeholder="mis. system-design-review"
                          class="w-full px-3 py-1.5 text-xs font-mono rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] disabled:opacity-60 focus:outline-none focus:border-[var(--accent-blue)]"
                        />
                      </div>
                      <div>
                        <label for="skill-desc" class="block text-[11px] font-medium text-[var(--text-primary)] mb-1">
                          Deskripsi Singkat
                        </label>
                        <input
                          id="skill-desc"
                          type="text"
                          bind:value={editingSkill.description}
                          placeholder="Kapan skill ini digunakan oleh asisten..."
                          class="w-full px-3 py-1.5 text-xs rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)]"
                        />
                      </div>
                    </div>

                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <div class="text-[11px] font-medium text-[var(--text-primary)] mb-1.5">
                          Peran AI Terkait
                        </div>
                        <div class="flex flex-wrap gap-1.5">
                          {#each AGENT_ROLE_OPTIONS as role (role.id)}
                            {@const checked = editingSkill.agents.includes(role.id)}
                            <button
                              type="button"
                              onclick={() =>
                                (editingSkill.agents = toggleArrayValue(editingSkill.agents, role.id))}
                              class="px-2.5 py-1 rounded-md text-[11px] border transition-colors {checked
                                ? 'border-[var(--accent-purple)]/60 bg-[var(--accent-purple)]/15 text-[var(--accent-purple)] font-medium'
                                : 'border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-secondary)]'}"
                            >
                              {role.label}
                            </button>
                          {/each}
                        </div>
                      </div>

                      <div>
                        <div class="text-[11px] font-medium text-[var(--text-primary)] mb-1.5">
                          Kapabilitas Alat
                        </div>
                        <div class="flex flex-wrap gap-1.5">
                          {#each TOOL_ACCESS_OPTIONS as tool (tool.id)}
                            {@const checked = editingSkill.tools.includes(tool.id)}
                            <button
                              type="button"
                              onclick={() =>
                                (editingSkill.tools = toggleArrayValue(editingSkill.tools, tool.id))}
                              class="px-2.5 py-1 rounded-md text-[11px] border transition-colors {checked
                                ? 'border-[var(--accent-cyan)]/60 bg-[var(--accent-cyan)]/15 text-[var(--accent-cyan)] font-medium'
                                : 'border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-secondary)]'}"
                            >
                              {tool.label}
                            </button>
                          {/each}
                        </div>
                      </div>
                    </div>

                    <div>
                      <label
                        for="skill-instructions"
                        class="block text-[11px] font-medium text-[var(--text-primary)] mb-1"
                      >
                        Instruksi & Pedoman Eksekusi
                      </label>
                      <textarea
                        id="skill-instructions"
                        rows="5"
                        bind:value={editingSkill.instructions}
                        class="w-full px-3 py-2 text-xs font-mono rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)] resize-y"
                      ></textarea>
                    </div>

                    <div class="flex justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onclick={() => (editingSkill = null)}
                        class="px-3 py-1.5 rounded-lg text-xs border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      >
                        Batal
                      </button>
                      <button
                        type="submit"
                        disabled={isSavingSkill}
                        class="px-3.5 py-1.5 rounded-lg text-xs font-medium bg-[var(--accent-blue)] text-[#21252B] hover:opacity-90 disabled:opacity-50"
                      >
                        {isSavingSkill ? 'Menyimpan...' : 'Simpan Skill'}
                      </button>
                    </div>
                  </form>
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

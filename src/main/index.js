import { app, shell, BrowserWindow, ipcMain, dialog, screen } from 'electron'
import { join, basename, relative, extname, resolve } from 'path'
import { fileURLToPath } from 'url'
import {
  resolveSafeWorkspacePath,
  resolveSafeSubpath,
  assertSafeEntryName,
  isHiddenAppEntryName
} from './utils/pathGuard.js'
import fs from 'fs/promises'
import { existsSync, readFileSync, writeFileSync, statSync, mkdirSync, cpSync } from 'fs'
import { handleSquirrelStartupEvent } from './utils/squirrelStartup.js'
import {
  getSystemFontList,
  readAppSettings,
  loadAllSettings,
  loadSettingsAiDetails,
  invalidateWorkspaceSettingsCache,
  saveAllSettings,
  saveWorkspaceAiDefaults,
  setActiveAcpAgentId,
  saveProviderCredential,
  testLocalProviderConnection,
  saveWorkspaceSkill,
  toggleWorkspaceSkill,
  deleteWorkspaceSkill,
  readWorkspaceSkillFile,
  createWorkspaceSkillFile,
  saveWorkspaceSkillMarkdown
} from './settingsService.js'
import {
  createTopicCreationThread,
  setThreadAgent,
  getOrCreateTopicThread,
  readThread,
  listWorkspaceThreads,
  deleteWorkspaceThread,
  renameWorkspaceThread,
  sendChatMessage,
  cancelActiveChatTurn,
  answerPendingQuestion,
  confirmAndLinkTopicFromThread,
  recordPermissionDecision,
  detectAvailableModels,
  DEFAULT_CLOUD_MODEL
} from './aiChatService.js'
import {
  fetchAcpRegistry,
  listInstalledAcpAgents,
  installAcpAgent,
  cancelAcpInstall,
  uninstallAcpAgent,
  setAcpAgentEnabled,
  saveAcpAgentEnv,
  testAcpAgentConnection,
  fetchAcpAgentModels,
  setAcpAgentPreferredModel,
  authenticateAcpAgent,
  cancelAcpAuthentication,
  logoutAcpAgent,
  resolveAcpPermission,
  cancelActiveAcpTurn,
  disposeAllAcpClients
} from './acpService.js'
import {
  loadAllWorkspaceRoadmaps,
  createEmptyFieldRoadmap,
  saveWorkspaceFieldRoadmap,
  saveFieldRoadmapFromPlan,
  importFilesToFieldSources
} from './roadmapService.js'
import {
  createNoteFile,
  readNoteFile,
  saveNoteFile,
  deleteNoteFile
} from './noteService.js'
import { deleteFieldResources } from './fieldService.js'
import {
  assertWorkspaceEntry,
  moveWorkspaceEntry,
  renameWorkspaceEntry,
  deleteWorkspaceEntry,
  duplicateWorkspaceFile,
  createWorkspaceFolder
} from './fileService.js'
import {
  migrateLegacyPracticeDirectory,
  listPracticeItems,
  readPracticeItem,
  deletePracticeItem,
  generateQuestionPractice,
  generateCodingPractice,
  createPracticeFromStructuredData,
  evaluateQuestionAnswer,
  resetQuestionAnswer,
  saveCodingDraft,
  switchCodingLanguage,
  evaluateDebuggingIdentification,
  runCodingTests,
  submitCodingSolution
} from './practiceService.js'

let mainWindow = null
let settingsWindow = null
let isSettingsWindowReady = false
let shouldShowSettingsWhenReady = false
let isAppQuitting = false
let activeWorkspaceContext = { path: null, name: null }

const APP_DISPLAY_NAME = 'Silicon'
const APP_USER_MODEL_ID = 'com.silicon.app'
const LEGACY_USER_DATA_DIR_NAME = 'notebook-se-learning-app'

app.setName(APP_DISPLAY_NAME)
if (process.platform === 'win32' && typeof app.setAppUserModelId === 'function') {
  app.setAppUserModelId(APP_USER_MODEL_ID)
}

function getAppIconPath() {
  const preferredFile = process.platform === 'win32' ? 'icon.ico' : 'icon.png'
  const candidates = [
    ...(process.resourcesPath
      ? [
          join(process.resourcesPath, preferredFile),
          join(process.resourcesPath, 'icon.png')
        ]
      : []),
    join(app.getAppPath(), 'resources', preferredFile),
    join(app.getAppPath(), 'resources', 'icon.png'),
    join(__dirname, '../../resources', preferredFile),
    join(__dirname, '../../resources', 'icon.png')
  ]
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate
  }
  return undefined
}

function migrateLegacyUserDataSync() {
  try {
    const currentDir = app.getPath('userData')
    const legacyDir = join(app.getPath('appData'), LEGACY_USER_DATA_DIR_NAME)
    if (
      !currentDir ||
      !legacyDir ||
      resolve(currentDir).toLowerCase() === resolve(legacyDir).toLowerCase()
    ) {
      return
    }
    if (!existsSync(legacyDir) || existsSync(join(currentDir, 'app-settings.json'))) {
      return
    }
    mkdirSync(currentDir, { recursive: true })
    const itemsToMigrate = [
      'app-settings.json',
      'ai-credentials.json',
      'recent-workspaces.json',
      'window-state.json',
      'acp'
    ]
    for (const item of itemsToMigrate) {
      const src = join(legacyDir, item)
      const dst = join(currentDir, item)
      if (existsSync(src) && !existsSync(dst)) {
        cpSync(src, dst, { recursive: true, force: false })
      }
    }
  } catch {
    // Abaikan kegagalan migrasi non-kritis agar startup tetap berjalan
  }
}

const isSquirrelStartupEvent = handleSquirrelStartupEvent()
if (!isSquirrelStartupEvent) {
  migrateLegacyUserDataSync()
}

function getWindowStateFilePath() {
  return join(app.getPath('userData'), 'window-state.json')
}

function isWindowBoundsVisibleOnDisplays(bounds) {
  try {
    const displays = screen.getAllDisplays()
    if (!Array.isArray(displays) || displays.length === 0) return true
    const bx1 = bounds.x
    const by1 = bounds.y
    const bx2 = bounds.x + bounds.width
    const by2 = bounds.y + bounds.height
    return displays.some((disp) => {
      const wa = disp?.workArea || disp?.bounds
      if (!wa) return false
      const overlapX = Math.max(0, Math.min(bx2, wa.x + wa.width) - Math.max(bx1, wa.x))
      const overlapY = Math.max(0, Math.min(by2, wa.y + wa.height) - Math.max(by1, wa.y))
      return overlapX >= 120 && overlapY >= 80
    })
  } catch {
    return true
  }
}

function readSavedWindowStateSync() {
  const defaults = { width: 1200, height: 780, isMaximized: false }
  try {
    const filePath = getWindowStateFilePath()
    if (!existsSync(filePath)) return defaults
    const parsed = JSON.parse(readFileSync(filePath, 'utf8'))
    if (!parsed || typeof parsed !== 'object') return defaults
    const width = Number.isFinite(Number(parsed.width)) ? Math.max(920, Math.round(Number(parsed.width))) : defaults.width
    const height = Number.isFinite(Number(parsed.height)) ? Math.max(620, Math.round(Number(parsed.height))) : defaults.height
    const isMaximized = Boolean(parsed.isMaximized)
    const hasPos = Number.isFinite(Number(parsed.x)) && Number.isFinite(Number(parsed.y))
    if (hasPos) {
      const candidate = {
        x: Math.round(Number(parsed.x)),
        y: Math.round(Number(parsed.y)),
        width,
        height
      }
      if (isWindowBoundsVisibleOnDisplays(candidate)) {
        return { ...candidate, isMaximized }
      }
    }
    return { width, height, isMaximized }
  } catch {
    return defaults
  }
}

function getWorkspaceSessionFilePath(workspacePath) {
  return join(workspacePath, '.silicon', 'session.json')
}

function sanitizeWorkspaceSession(raw) {
  if (!raw || typeof raw !== 'object') return null
  const clampNum = (val, min, max, fallback) => {
    const n = Number(val)
    if (!Number.isFinite(n)) return fallback
    return Math.min(max, Math.max(min, Math.round(n)))
  }
  const allowedPanes = new Set(['graph', 'field-menu', 'roadmap', 'note', 'practice', 'skill', 'acp-registry'])
  const activeMainPane = allowedPanes.has(raw.activeMainPane) ? raw.activeMainPane : 'graph'

  const rawTabs = Array.isArray(raw.tabs) ? raw.tabs.slice(0, 40) : []
  const tabs = []
  const seenTabIds = new Set()
  for (const t of rawTabs) {
    if (!t || typeof t !== 'object') continue
    if (t.kind === 'note' && t.path) {
      const id = 'note:' + t.path
      if (seenTabIds.has(id)) continue
      seenTabIds.add(id)
      tabs.push({
        kind: 'note',
        path: String(t.path),
        relativePath: String(t.relativePath || ''),
        fileName: String(t.fileName || ''),
        title: String(t.title || ''),
        isPreview: Boolean(t.isPreview)
      })
    } else if (t.kind === 'roadmap' && t.fieldName) {
      const id = 'roadmap:' + String(t.fieldName).toLowerCase()
      if (seenTabIds.has(id)) continue
      seenTabIds.add(id)
      tabs.push({
        kind: 'roadmap',
        fieldName: String(t.fieldName)
      })
    } else if (t.kind === 'skill' && t.skillId) {
      const id = 'skill:' + t.skillId
      if (seenTabIds.has(id)) continue
      seenTabIds.add(id)
      tabs.push({
        kind: 'skill',
        skillId: String(t.skillId),
        title: String(t.title || t.skillId)
      })
    } else if (t.kind === 'practice') {
      if (seenTabIds.has('practice')) continue
      seenTabIds.add('practice')
      tabs.push({
        kind: 'practice',
        title: String(t.title || 'Latihan')
      })
    } else if (t.kind === 'acp-registry') {
      if (seenTabIds.has('acp-registry')) continue
      seenTabIds.add('acp-registry')
      tabs.push({ kind: 'acp-registry' })
    }
  }

  const p = raw.panels && typeof raw.panels === 'object' ? raw.panels : {}
  const panels = {
    isFileTreeOpen: Boolean(p.isFileTreeOpen),
    fileTreeWidth: clampNum(p.fileTreeWidth, 180, 420, 230),
    selectedTreePath: p.selectedTreePath ? String(p.selectedTreePath) : null,
    isChatPanelOpen: Boolean(p.isChatPanelOpen),
    isThreadsPanelOpen: Boolean(p.isThreadsPanelOpen),
    isAiChatExpanded: Boolean(p.isAiChatExpanded),
    leftAiSidebarWidth: clampNum(p.leftAiSidebarWidth, 280, 620, 460),
    rightAiSidebarWidth: clampNum(p.rightAiSidebarWidth, 280, 620, 480)
  }

  let camera = null
  if (raw.camera && typeof raw.camera === 'object') {
    const sc = Number(raw.camera.scale)
    const px = Number(raw.camera.panX)
    const py = Number(raw.camera.panY)
    const ox = Number(raw.camera.offsetX)
    const oy = Number(raw.camera.offsetY)
    if (Number.isFinite(sc) && Number.isFinite(px) && Number.isFinite(py)) {
      camera = {
        scale: Math.min(2.4, Math.max(0.35, sc)),
        panX: px,
        panY: py,
        ...(Number.isFinite(ox) && Number.isFinite(oy) ? { offsetX: ox, offsetY: oy } : {})
      }
    }
  }

  let practice = null
  if (raw.practice && typeof raw.practice === 'object') {
    const pr = raw.practice
    practice = {
      activeFilePath: pr.activeFilePath ? String(pr.activeFilePath) : null,
      activeCategory: ['all', 'questions', 'coding'].includes(pr.activeCategory) ? pr.activeCategory : 'all',
      searchQuery: typeof pr.searchQuery === 'string' ? pr.searchQuery : '',
      sortBy: ['default', 'difficulty', 'status', 'title', 'lastSubmitted'].includes(pr.sortBy) ? pr.sortBy : 'default',
      sortDir: pr.sortDir === 'asc' ? 'asc' : 'desc',
      showFieldTags: pr.showFieldTags !== false,
      filterMatchMode: pr.filterMatchMode === 'any' ? 'any' : 'all',
      filterRules: Array.isArray(pr.filterRules)
        ? pr.filterRules
            .filter((r) => r && typeof r === 'object' && r.field)
            .slice(0, 20)
            .map((r) => ({
              id: String(r.id || ('rule-' + Math.random().toString(36).slice(2, 7))),
              field: String(r.field),
              operator: r.operator === 'is_not' ? 'is_not' : 'is',
              value: String(r.value ?? '')
            }))
        : []
    }
  }

  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    activeMainPane,
    activeNotePath: raw.activeNotePath ? String(raw.activeNotePath) : null,
    activeRoadmapField: raw.activeRoadmapField ? String(raw.activeRoadmapField) : null,
    activeSkillId: raw.activeSkillId ? String(raw.activeSkillId) : null,
    tabs,
    panels,
    activeAiThreadId: raw.activeAiThreadId ? String(raw.activeAiThreadId) : null,
    selectedFieldFilter: typeof raw.selectedFieldFilter === 'string' ? raw.selectedFieldFilter : '',
    camera,
    practice
  }
}

async function readWorkspaceSession(workspacePath) {
  if (!workspacePath) return null
  try {
    const filePath = getWorkspaceSessionFilePath(workspacePath)
    if (!existsSync(filePath)) return null
    const raw = await fs.readFile(filePath, 'utf-8')
    return sanitizeWorkspaceSession(JSON.parse(raw))
  } catch {
    return null
  }
}

async function writeWorkspaceSession(workspacePath, session) {
  if (!workspacePath) return { ok: false }
  const clean = sanitizeWorkspaceSession(session)
  if (!clean) return { ok: false }
  await fs.mkdir(join(workspacePath, '.silicon'), { recursive: true })
  await fs.writeFile(getWorkspaceSessionFilePath(workspacePath), JSON.stringify(clean, null, 2), 'utf-8')
  return { ok: true, session: clean }
}

function getRecentWorkspacesFilePath() {
  return join(app.getPath('userData'), 'recent-workspaces.json')
}

async function readRecentWorkspaces() {
  const filePath = getRecentWorkspacesFilePath()
  try {
    if (!existsSync(filePath)) {
      return []
    }
    const raw = await fs.readFile(filePath, 'utf-8')
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed)) {
      return parsed.filter(
        (item) => !item.isSample && item.path && !item.path.toLowerCase().includes('path\\to\\workspace')
      )
    }
    return []
  } catch {
    return []
  }
}

async function saveRecentWorkspace(workspaceEntry) {
  const list = await readRecentWorkspaces()
  const filtered = list.filter(
    (item) => item.path.toLowerCase() !== workspaceEntry.path.toLowerCase()
  )
  const updated = [
    {
      ...workspaceEntry,
      lastOpened: new Date().toISOString()
    },
    ...filtered
  ]
  const filePath = getRecentWorkspacesFilePath()
  await fs.writeFile(filePath, JSON.stringify(updated, null, 2), 'utf-8')
  return updated
}

function sanitizeFileName(rawName) {
  return rawName.replace(/[<>:"/\\|?*]/g, '-').trim()
}

/**
 * Menginisialisasi struktur direktori standar Workspace sesuai notebook-app/syntax.md (FR-02-01)
 */
async function scaffoldWorkspaceStructure(workspacePath, options = {}) {
  const { name = basename(workspacePath), description = '' } = options

  // Workspace baru cukup diinisialisasi dengan direktori internal .silicon saja (konten workspace bebas)
  const directories = [
    join(workspacePath, '.silicon'),
    join(workspacePath, '.silicon', 'practice', 'questions'),
    join(workspacePath, '.silicon', 'practice', 'coding'),
    join(workspacePath, '.silicon', 'ai', 'skills', 'pseudocode'),
    join(workspacePath, '.silicon', 'ai', 'skills', 'interactive-design'),
    join(workspacePath, '.silicon', 'ai', 'skills', 'create-field'),
    join(workspacePath, '.silicon', 'ai', 'skills', 'create-soal'),
    join(workspacePath, '.silicon', 'ai', 'agents')
  ]

  for (const dir of directories) {
    await fs.mkdir(dir, { recursive: true })
  }

  // .silicon/settings.json
  const settingsPath = join(workspacePath, '.silicon', 'settings.json')
  let settings = null
  if (existsSync(settingsPath)) {
    try {
      const raw = await fs.readFile(settingsPath, 'utf-8')
      settings = JSON.parse(raw)
    } catch {
      settings = null
    }
  }

  if (!settings) {
    settings = {
      workspaceName: name,
      description: description || '',
      createdAt: new Date().toISOString(),
      appearance: {
        theme: 'atom-one-dark',
        fontSans: 'Segoe UI',
        fontMono: 'Consolas'
      },
      aiDefaults: {
        model: DEFAULT_CLOUD_MODEL,
        thinkingLevel: 'Medium'
      },
      fields: []
    }
    await fs.writeFile(settingsPath, JSON.stringify(settings, null, 2), 'utf-8')
  }

  // .silicon/ai/skills/
  const pseudocodeSkillPath = join(workspacePath, '.silicon', 'ai', 'skills', 'pseudocode', 'SKILL.md')
  let shouldWritePseudocodeSkill = !existsSync(pseudocodeSkillPath)
  if (!shouldWritePseudocodeSkill) {
    try {
      const existingPseudocode = await fs.readFile(pseudocodeSkillPath, 'utf-8')
      if (
        existingPseudocode.includes(
          'Gunakan notasi algoritmik standar saat membantu pelajar merancang solusi.'
        )
      ) {
        shouldWritePseudocodeSkill = true
      }
    } catch {
      shouldWritePseudocodeSkill = true
    }
  }
  if (shouldWritePseudocodeSkill) {
    await fs.writeFile(pseudocodeSkillPath, "---\nname: pseudocode\ndescription: Membuat pseudocode menggunakan notasi algoritmik standar buku Algoritma dan Pemrograman karya Rinaldi Munir dengan modifikasi keyword struktur utama menjadi lowercase (program, kamus, algoritma). Gunakan skill ini saat pengguna meminta pembuatan pseudocode, konversi kode ke pseudocode, atau penulisan algoritma dalam format notasi algoritmik Rinaldi Munir.\n---\n# Pseudocode Rinaldi Munir\n\nSkill ini memandu pembuatan pseudocode sesuai notasi algoritmik pada buku *Algoritma dan Pemrograman* karya Rinaldi Munir, dengan penyesuaian khusus pada tiga keyword struktur utama.\n\n## When to Use\n\n- Pengguna meminta dibuatkan pseudocode untuk suatu masalah, logika, atau soal pemrograman.\n- Pengguna meminta konversi kode program (C, C++, Python, Java, Go, dll.) ke dalam bentuk pseudocode.\n- Pengguna menyebut notasi algoritmik, format Rinaldi Munir, atau format `program` / `kamus` / `algoritma`.\n\n## Aturan Modifikasi Khusus\n\nTerapkan perubahan berikut secara konsisten pada setiap pseudocode yang dihasilkan:\n\n- Gunakan `program` (lowercase), bukan `PROGRAM`.\n- Gunakan `kamus` (lowercase), bukan `DEKLARASI`.\n- Gunakan `algoritma` (lowercase), bukan `ALGORITMA`.\n\n## Struktur dan Sintaks Standar\n\n### 1. Kerangka Utama Program\n\n```text\nprogram NamaProgram\n{ Penjelasan singkat mengenai spesifikasi dan tujuan program }\n\nkamus\n{ Deklarasi konstanta, tipe bentukan, variabel, prosedur, dan fungsi }\n\nalgoritma\n{ Langkah-langkah eksekusi algoritma }\n```\n\n### 2. Komentar\n\n- Tulis komentar di dalam kurung kurawal `{ ... }`.\n- Sertakan komentar spesifikasi tepat di bawah baris `program`, `procedure`, atau `function`.\n\n### 3. Bagian `kamus` (Deklarasi)\n\n- **Tipe data dasar**: `integer`, `real`, `char`, `string`, `boolean`.\n- **Variabel**: `nama_var : tipe_data` (contoh: `x, y : integer`).\n- **Konstanta**: `const NAMA_KONSTANTA = nilai` (contoh: `const PHI = 3.14`).\n- **Tipe bentukan (record)**:\n\n```text\ntype Mahasiswa : < nim : string,\n                   nama : string,\n                   ipk : real >\n```\n\n- **Larik (array)**: `tab : array [1..100] of integer`.\n\n### 4. Operasi Dasar di Bagian `algoritma`\n\n- **Assignment (pengisian nilai)**: gunakan tanda panah kiri `<-` atau `←` (contoh: `x ← 10`).\n- **Input**: `read(x)`\n- **Output**: `write(x)`\n- **Operator relasional**: `=`, `≠` (atau `!=`), `<`, `<=`, `>`, `>=`.\n- **Operator logika**: `and`, `or`, `not`.\n- **Operator aritmatika**: `+`, `-`, `*`, `/`, `div` (pembagian bulat), `mod` (sisa bagi).\n\n### 5. Percabangan (Kondisional)\n\n- **If-Then-Else**:\n\n```text\nif <kondisi> then\n    <aksi_1>\nelse\n    <aksi_2>\nendif\n```\n\n- **Depend On (Case)**:\n\n```text\ndepend on (<ekspresi>)\n    <nilai_1> : <aksi_1>\n    <nilai_2> : <aksi_2>\n    otherwise : <aksi_default>\nenddepend\n```\n\n### 6. Pengulangan (Looping)\n\n- **For**:\n\n```text\nfor i ← 1 to N do\n    <aksi>\nendfor\n```\n\n(Gunakan `downto` untuk pengulangan menurun.)\n\n- **While**:\n\n```text\nwhile <kondisi> do\n    <aksi>\nendwhile\n```\n\n- **Repeat-Until**:\n\n```text\nrepeat\n    <aksi>\nuntil <kondisi>\n```\n\n### 7. Prosedur dan Fungsi\n\n- **Prosedur** (sertakan mode parameter `input`, `output`, atau `input/output`):\n\n```text\nprocedure NamaProsedur(input a : integer, output hasil : integer)\n{ Spesifikasi prosedur }\n\nkamus\n{ Variabel lokal jika ada }\n\nalgoritma\n    <aksi>\n```\n\n- **Fungsi** (sertakan tipe nilai balik dengan `->`):\n\n```text\nfunction NamaFungsi(input a : integer) -> integer\n{ Spesifikasi fungsi }\n\nkamus\n{ Variabel lokal jika ada }\n\nalgoritma\n    <aksi>\n    return <nilai>\n```\n\n## Steps\n\n1. Pahami masalah atau kode sumber yang diberikan pengguna.\n2. Identifikasi semua variabel, konstanta, tipe bentukan, prosedur, dan fungsi yang dibutuhkan, lalu deklarasikan seluruhnya di bagian `kamus`.\n3. Tulis logika penyelesaian secara terstruktur di bagian `algoritma` menggunakan sintaks notasi algoritmik Rinaldi Munir.\n4. Pastikan keyword struktur utama menggunakan `program`, `kamus`, dan `algoritma` dalam huruf kecil (lowercase).\n5. Sajikan pseudocode di dalam blok kode yang rapi dengan indentasi yang jelas.\n\n## Gotchas\n\n- Jangan pernah menulis `PROGRAM`, `DEKLARASI`, atau `ALGORITMA` dalam huruf kapital, dan jangan gunakan kata `deklarasi` sebagai pengganti `kamus`.\n- Jangan mencampur sintaks bahasa pemrograman tertentu (seperti `print()`, `def`, `int x = 0;`, atau kurung kurawal `{}` sebagai blok kode) ke dalam pseudocode.\n- Pastikan setiap variabel yang dipakai di bagian `algoritma` sudah dideklarasikan terlebih dahulu di bagian `kamus`.\n", 'utf-8')
  }

  const interactiveDesignSkillPath = join(
    workspacePath,
    '.silicon',
    'ai',
    'skills',
    'interactive-design',
    'SKILL.md'
  )
  if (!existsSync(interactiveDesignSkillPath)) {
    await fs.writeFile(
      interactiveDesignSkillPath,
      `---\nname: interactive-design\ndescription: Merancang simulasi interaktif, grafik Plotly, dan visualisasi konsep teknik.\n---\n\n# Interactive Design Skill\nBantu pelajar memahami konsep abstrak melalui visualisasi data dan persamaan.\n`,
      'utf-8'
    )
  }

  const createFieldSkillPath = join(
    workspacePath,
    '.silicon',
    'ai',
    'skills',
    'create-field',
    'SKILL.md'
  )
  if (!existsSync(createFieldSkillPath)) {
    await fs.writeFile(
      createFieldSkillPath,
      `---\nname: create-field\ndescription: Memandu pembuatan Bidang & Roadmap pembelajaran Software Engineering terstruktur lengkap dengan pemetaan pemahaman awal (probing) yang variatif dan acak.\nenabled: true\nagents:\n  - TEACHING_AGENT\n  - RESEARCH_AGENT\ntools:\n  - web_search\n  - read_file\n---\n\n# Skill /create-field\n1. Aktifkan penuh alur pembuatan bidang baru dan kaitkan topik yang diminta secara eksplisit dengan Software Engineering.\n2. Lakukan klarifikasi preferensi belajar (1 pertanyaan interaktif) lalu lanjutkan 3-5 soal probing pemahaman awal (SATU soal per giliran).\n3. WAJIB buat setiap soal probing benar-benar acak, segar, dan variatif di setiap sesi (hindari contoh buku teks klise yang berulang, acak skenario/angka/dimensi kognitif, gunakan default 5 opsi (A–E, atau jumlah opsi lain minimal 2 bila lebih sesuai) serta acak posisi kunci jawaban) sambil tetap 100% relevan dengan bidang yang diminta.\n4. Susun rancangan roadmap perguruan tinggi yang lengkap (WAJIB minimal 50 node materi spesifik, disarankan 50-70 node, terkelompok dalam 8-14 group dengan struktur DAG bercabang). Kamu dapat mengirim modul secara bertahap (2-3 batch @ 25-30 node dengan append: true pada propose_topic_plan) agar JSON selalu valid dan tidak terpotong — termasuk ketika diminta bersamaan dengan /create-soal di thread yang sama.\n5. Jangan membuat folder atau file catatan Markdown secara otomatis saat membentuk bidang.\n`,
      'utf-8'
    )
  }

  const createSoalSkillPath = join(
    workspacePath,
    '.silicon',
    'ai',
    'skills',
    'create-soal',
    'SKILL.md'
  )
  if (!existsSync(createSoalSkillPath)) {
    await fs.writeFile(
      createSoalSkillPath,
      `---\nname: create-soal\ndescription: Merancang dan menyimpan latihan soal tunggal (langsung to-the-point atau teks panjang dengan sub-soal berlapis) maupun latihan coding secara interaktif dengan tingkat kesulitan AI antara level 1 hingga 5.\nenabled: true\nagents:\n  - EVALUATION_AGENT\n  - CODING_AGENT\ntools:\n  - read_file\n  - write_file\n  - web_search\n---\n\n# Skill /create-soal\n1. Identifikasi topik/materi yang diminta pelajar dari prompt /create-soal.\n2. Sebelum membuat file latihan, WAJIB tanyakan informasi relevan yang belum disebutkan pelajar menggunakan kartu pertanyaan interaktif (satu pertanyaan per giliran), mencakup:\n   - Gaya/jenis latihan: Soal Langsung (to-the-point), Soal Teks Panjang / Bertingkat (sub-soal berlapis), atau Latihan Coding (pilih mode: Implementasi Solusi atau Debugging, serta kebijakan bahasa: Bebas atau Dibatasi ke bahasa tertentu).\n   - Tipe jawaban (untuk Latihan Soal): Pilihan Ganda (tepat 5 opsi A-E), Isian Bilangan, Isian Singkat, Teks Markdown, atau Campuran (untuk soal bersub-soal).\n   - Tingkat kesulitan (WAJIB hanya level 1 sampai 5 — AI DILARANG membuat kesulitan di atas level 5).\n3. Jika pelajar sudah menyebutkan sebagian detail pada prompt awalnya, cukup tanyakan detail penting yang masih kurang.\n4. Untuk soal pilihan ganda, WAJIB susun tepat 5 opsi jawaban (A, B, C, D, E). Tidak ada opsi "Saya tidak tau".\n5. Setelah informasi lengkap, susun satu latihan soal berkualitas setara perguruan tinggi (mendukung Markdown & LaTeX) dengan kesulitan STRICT 1 hingga 5 lalu simpan ke halaman Latihan menggunakan alat pembuatan latihan.\n`,
      'utf-8'
    )
  }

  // .silicon/ai/agents/
  const agents = [
    {
      file: 'TEACHING_AGENT.md',
      content: `# Teaching Agent\nBertugas menyusun kurikulum/silabus setara pendidikan perguruan tinggi, mengaitkan bidang ilmu dengan Software Engineering, melakukan probing awal (5-10 soal dasar), serta memandu discovery learning dan project-based learning.\n`
    },
    {
      file: 'RESEARCH_AGENT.md',
      content: `# Research Agent\nBertugas meneliti setiap topik/materi secara mendalam, mencari referensi eksternal yang kredibel, serta memastikan kebenaran konten.\n`
    },
    {
      file: 'CODING_AGENT.md',
      content: `# Coding Agent\nBertugas merancang soal latihan coding beserta test case, mengeksekusi script terminal secara terisolasi, membuat simulasi Streamlit, serta memberikan code review pada Project.\n`
    },
    {
      file: 'EVALUATION_AGENT.md',
      content: `# Evaluation Agent\nBertugas membuat soal latihan berformat ~~~question dari catatan, memeriksa jawaban secara akurat, menilai sesi Blurting, dan memperbarui performa pelajar.\n`
    }
  ]

  for (const agent of agents) {
    const agentPath = join(workspacePath, '.silicon', 'ai', 'agents', agent.file)
    if (!existsSync(agentPath)) {
      await fs.writeFile(agentPath, agent.content, 'utf-8')
    }
  }



  await migrateLegacyPracticeDirectory(workspacePath)
  invalidateWorkspaceSettingsCache(workspacePath)

  return {
    name: settings.workspaceName || name,
    path: workspacePath,
    description: settings.description || description || ''
  }
}

/**
 * Membaca pohon direktori Workspace dengan menyembunyikan folder .silicon/ (FR-02-02 & Rule 01)
 */
async function readWorkspaceFileTree(workspacePath, currentDir = workspacePath) {
  if (!existsSync(currentDir)) return []
  const entries = await fs.readdir(currentDir, { withFileTypes: true })

  // Sembunyikan .silicon (case-insensitive & trailing dot), file sistem, dan symlink
  const visibleEntries = entries.filter(
    (entry) => !entry.isSymbolicLink() && !isHiddenAppEntryName(entry.name) && !entry.name.startsWith('.DS_Store')
  )

  visibleEntries.sort((a, b) => {
    if (a.isDirectory() && !b.isDirectory()) return -1
    if (!a.isDirectory() && b.isDirectory()) return 1
    return a.name.localeCompare(b.name, 'id')
  })

  const nodes = []
  for (const entry of visibleEntries) {
    const fullPath = join(currentDir, entry.name)
    const relPath = relative(workspacePath, fullPath).replace(/\\/g, '/')
    if (entry.isDirectory()) {
      const children = await readWorkspaceFileTree(workspacePath, fullPath)
      nodes.push({
        name: entry.name,
        path: fullPath,
        relativePath: relPath,
        type: 'directory',
        children
      })
    } else {
      nodes.push({
        name: entry.name,
        path: fullPath,
        relativePath: relPath,
        extension: extname(entry.name).toLowerCase(),
        type: 'file'
      })
    }
  }
  return nodes
}

/**
 * Mem-parsing frontmatter YAML sederhana dan wikilinks [[...]] dari file Markdown catatan
 */
function parseMarkdownNoteMetadata(rawContent, fallbackTitle, fallbackField) {
  let title = fallbackTitle
  const tags = []
  const links = []
  let body = rawContent

  const fmMatch = rawContent.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/)
  if (fmMatch) {
    const fmBlock = fmMatch[1]
    body = rawContent.slice(fmMatch[0].length).trim()

    const titleMatch = fmBlock.match(/^title:[ \t]*["']?([^\r\n]+?)["']?[ \t]*$/m)
    if (titleMatch && titleMatch[1]) {
      title = titleMatch[1].trim()
    }

    const lines = fmBlock.split(/\r?\n/)
    let activeListKey = null
    for (const line of lines) {
      const keyMatch = line.match(/^([a-zA-Z0-9_-]+):\s*$/)
      if (keyMatch) {
        activeListKey = keyMatch[1].toLowerCase()
        continue
      }
      const itemMatch = line.match(/^\s*-\s*["']?(.+?)["']?\s*$/)
      if (itemMatch && activeListKey) {
        const val = itemMatch[1].trim()
        if (activeListKey === 'tags' || activeListKey === 'bidang') {
          tags.push(val)
        } else if (activeListKey === 'links' || activeListKey === 'connections') {
          links.push(val)
        }
      } else if (!line.match(/^\s/)) {
        activeListKey = null
      }
    }
  }

  // Ekstrak wikilinks [[Target]] dari body markdown
  const wikiRegex = /\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g
  let match
  while ((match = wikiRegex.exec(body)) !== null) {
    const targetName = match[1].trim()
    if (targetName && !links.includes(targetName)) {
      links.push(targetName)
    }
  }

  const resolvedField = fallbackField || (tags.length > 0 && tags[0] !== 'Umum' ? tags[0] : null)

  return {
    title,
    tags: tags.length > 0 ? tags : resolvedField ? [resolvedField] : [],
    field: resolvedField,
    links,
    excerpt: body
      .replace(/^#+\s+.*$/gm, '')
      .replace(/\*\*Koneksi Konsep:\*\*.*$/gm, '')
      .trim()
      .slice(0, 220)
  }
}

/**
 * Mengindeks seluruh Field terdaftar dan Node catatan Markdown di seluruh workspace
 * (kecuali folder internal .silicon/) untuk dirender pada Graph View.
 */
async function buildWorkspaceGraphData(workspacePath) {
  const settingsPath = join(workspacePath, '.silicon', 'settings.json')
  let settings = {}
  if (existsSync(settingsPath)) {
    try {
      settings = JSON.parse(await fs.readFile(settingsPath, 'utf-8'))
    } catch {
      settings = {}
    }
  }

  const registeredFields = Array.isArray(settings.fields)
    ? settings.fields.map((f) => String(f || '').trim()).filter(Boolean)
    : []
  const fieldSet = new Set(registeredFields)
  const registeredFieldMap = new Map()
  for (const fieldName of registeredFields) {
    registeredFieldMap.set(fieldName.toLowerCase(), fieldName)
    const sanitizedKey = sanitizeFileName(fieldName).toLowerCase()
    if (sanitizedKey && !registeredFieldMap.has(sanitizedKey)) {
      registeredFieldMap.set(sanitizedKey, fieldName)
    }
  }

  const nodes = []

  function resolveRegisteredFieldForNote(parsedTags, relPath) {
    for (const tag of Array.isArray(parsedTags) ? parsedTags : []) {
      const matched = registeredFieldMap.get(String(tag || '').trim().toLowerCase())
      if (matched) return matched
    }
    const dirSegments = String(relPath || '').split('/').slice(0, -1)
    for (const seg of dirSegments) {
      const matched = registeredFieldMap.get(String(seg || '').trim().toLowerCase())
      if (matched) return matched
    }
    return null
  }

  async function scanWorkspaceMarkdownFiles(currentDir) {
    if (!existsSync(currentDir)) return
    const entries = await fs.readdir(currentDir, { withFileTypes: true })
    for (const entry of entries) {
      if (
        entry.isSymbolicLink() ||
        isHiddenAppEntryName(entry.name) ||
        entry.name.startsWith('.DS_Store')
      ) {
        continue
      }
      const fullPath = join(currentDir, entry.name)
      if (entry.isDirectory()) {
        await scanWorkspaceMarkdownFiles(fullPath)
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
        const raw = await fs.readFile(fullPath, 'utf-8')
        const fallbackTitle = entry.name.replace(/\.md$/i, '')
        const relPath = relative(workspacePath, fullPath).replace(/\\/g, '/')
        const parsed = parseMarkdownNoteMetadata(raw, fallbackTitle, null)
        const resolvedField = resolveRegisteredFieldForNote(parsed.tags, relPath)
        nodes.push({
          id: relPath,
          title: parsed.title,
          fileName: entry.name,
          path: fullPath,
          relativePath: relPath,
          field: resolvedField,
          tags: parsed.tags,
          rawLinks: parsed.links,
          excerpt: parsed.excerpt
        })
      }
    }
  }

  await scanWorkspaceMarkdownFiles(workspacePath)

  const nodeBelongsToField = (node, fieldName) => {
    const targetLower = String(fieldName || '').trim().toLowerCase()
    if (!targetLower) return false
    if (String(node?.field || '').trim().toLowerCase() === targetLower) return true
    return (
      Array.isArray(node?.tags) &&
      node.tags.some((t) => String(t || '').trim().toLowerCase() === targetLower)
    )
  }

  const fields = Array.from(fieldSet).map((fieldName) => {
    const fieldNodes = nodes.filter((n) => nodeBelongsToField(n, fieldName))
    return {
      id: fieldName,
      name: fieldName,
      nodeCount: fieldNodes.length
    }
  })

  // Bangun graf koneksi (links) antar-node berdasarkan rawLinks dan kohesi Field
  const nodeByTitle = new Map()
  for (const n of nodes) {
    nodeByTitle.set(n.title.toLowerCase(), n)
    nodeByTitle.set(n.fileName.replace(/\.md$/i, '').toLowerCase(), n)
  }

  const edgeSet = new Set()
  const links = []

  function addLink(sourceId, targetId, field = null) {
    if (!sourceId || !targetId || sourceId === targetId) return
    const key = [sourceId, targetId].sort().join('::')
    if (edgeSet.has(key)) return
    edgeSet.add(key)
    links.push({
      id: key,
      source: sourceId,
      target: targetId,
      field
    })
  }

  for (const node of nodes) {
    for (const targetTitle of node.rawLinks || []) {
      const targetNode = nodeByTitle.get(targetTitle.toLowerCase())
      if (targetNode) {
        addLink(
          node.id,
          targetNode.id,
          node.field && node.field === targetNode.field ? node.field : null
        )
      }
    }
  }

  // Pastikan di dalam setiap Field yang memiliki >1 node, semua node terhubung ke dalam klaster Field-nya
  for (const field of fields) {
    const memberNodes = nodes.filter((n) => nodeBelongsToField(n, field.name))
    if (memberNodes.length > 1) {
      const hubNode = memberNodes[0]
      for (let i = 1; i < memberNodes.length; i++) {
        const candidate = memberNodes[i]
        const hasAnyEdgeInField = links.some(
          (l) =>
            (l.source === candidate.id && memberNodes.some((m) => m.id === l.target)) ||
            (l.target === candidate.id && memberNodes.some((m) => m.id === l.source))
        )
        if (!hasAnyEdgeInField) {
          addLink(hubNode.id, candidate.id, field.name)
        }
      }
    }
  }

  const roadmaps = await loadAllWorkspaceRoadmaps(workspacePath, fields, nodes)

  return {
    settings,
    fields,
    nodes,
    links,
    roadmaps
  }
}

function createWindow() {
  const savedWinState = readSavedWindowStateSync()
  const hasSavedPos = Number.isFinite(savedWinState.x) && Number.isFinite(savedWinState.y)
  let lastNormalBounds = {
    width: savedWinState.width,
    height: savedWinState.height,
    ...(hasSavedPos ? { x: savedWinState.x, y: savedWinState.y } : {})
  }
  let winStateSaveTimer = null

  const saveWindowStateSync = () => {
    if (!mainWindow || mainWindow.isDestroyed()) return
    try {
      const isMax = mainWindow.isMaximized()
      if (!isMax && !mainWindow.isMinimized()) {
        lastNormalBounds = mainWindow.getBounds()
      }
      const payload = {
        ...lastNormalBounds,
        isMaximized: isMax
      }
      writeFileSync(getWindowStateFilePath(), JSON.stringify(payload, null, 2), 'utf8')
    } catch {
      // Abaikan kegagalan penulisan state jendela
    }
  }

  const scheduleWindowStateSave = () => {
    if (winStateSaveTimer) clearTimeout(winStateSaveTimer)
    winStateSaveTimer = setTimeout(() => {
      winStateSaveTimer = null
      saveWindowStateSync()
    }, 250)
  }

  mainWindow = new BrowserWindow({
    width: savedWinState.width,
    height: savedWinState.height,
    ...(hasSavedPos ? { x: savedWinState.x, y: savedWinState.y } : {}),
    minWidth: 920,
    minHeight: 620,
    title: APP_DISPLAY_NAME,
    icon: getAppIconPath(),
    frame: false,
    show: false,
    backgroundColor: '#282C34',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  mainWindow.on('ready-to-show', () => {
    if (savedWinState.isMaximized && !mainWindow.isMaximized()) {
      mainWindow.maximize()
    }
    mainWindow.show()
  })

  mainWindow.on('resize', () => {
    scheduleWindowStateSave()
  })

  mainWindow.on('move', () => {
    scheduleWindowStateSave()
  })

  mainWindow.on('maximize', () => {
    mainWindow?.webContents.send('window:maximized-changed', true)
    scheduleWindowStateSave()
  })

  mainWindow.on('unmaximize', () => {
    mainWindow?.webContents.send('window:maximized-changed', false)
    scheduleWindowStateSave()
  })

  mainWindow.on('close', () => {
    if (winStateSaveTimer) {
      clearTimeout(winStateSaveTimer)
      winStateSaveTimer = null
    }
    saveWindowStateSync()
  })

  mainWindow.on('closed', () => {
    mainWindow = null
    if (settingsWindow && !settingsWindow.isDestroyed()) {
      settingsWindow.destroy()
      settingsWindow = null
      isSettingsWindowReady = false
      shouldShowSettingsWhenReady = false
    }
  })

  attachNavigationGuards(mainWindow)

  if (process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

function parseSafeExternalUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim()
  if (!trimmed) return null
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null
    }
    return parsed.toString()
  } catch {
    return null
  }
}

function openSafeExternalUrl(rawUrl) {
  const safeUrl = parseSafeExternalUrl(rawUrl)
  if (!safeUrl) return false
  shell.openExternal(safeUrl).catch(() => {})
  return true
}

function isAllowedAppNavigationUrl(targetUrl) {
  const raw = String(targetUrl || '').trim()
  if (!raw) return false
  try {
    const parsed = new URL(raw)
    if (process.env['ELECTRON_RENDERER_URL']) {
      const devOrigin = new URL(process.env['ELECTRON_RENDERER_URL']).origin
      return parsed.origin === devOrigin
    }
    if (parsed.protocol !== 'file:') return false
    const targetFile = resolve(fileURLToPath(parsed))
    const allowedHtml = resolve(join(__dirname, '../renderer/index.html'))
    return targetFile.toLowerCase() === allowedHtml.toLowerCase()
  } catch {
    return false
  }
}

function attachNavigationGuards(win) {
  if (!win || win.isDestroyed()) return
  win.webContents.setWindowOpenHandler((details) => {
    openSafeExternalUrl(details?.url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (event, navUrl) => {
    if (!isAllowedAppNavigationUrl(navUrl)) {
      event.preventDefault()
      openSafeExternalUrl(navUrl)
    }
  })
  win.webContents.on('will-redirect', (event, navUrl) => {
    if (!isAllowedAppNavigationUrl(navUrl)) {
      event.preventDefault()
      openSafeExternalUrl(navUrl)
    }
  })
}

async function ensureSettingsWindow(options = {}) {
  const workspacePath =
    options.workspacePath !== undefined ? options.workspacePath : activeWorkspaceContext.path
  const workspaceName =
    options.workspaceName !== undefined ? options.workspaceName : activeWorkspaceContext.name
  const tab = options.tab || 'general'
  const showImmediately = options.showImmediately !== false

  if (settingsWindow && !settingsWindow.isDestroyed()) {
    if (showImmediately) {
      shouldShowSettingsWhenReady = true
    }
    const initialData = await loadAllSettings(workspacePath || null, {
      includeAiDetails: false
    })
    if (!settingsWindow || settingsWindow.isDestroyed()) {
      return { opened: false, reused: false }
    }
    const isLight = initialData?.appSettings?.appearance?.theme === 'atom-one-light'
    settingsWindow.setBackgroundColor(isLight ? '#FAFAFA' : '#282C34')
    settingsWindow.webContents.send('settings:context-changed', {
      workspacePath: workspacePath || null,
      workspaceName: workspaceName || null,
      tab,
      initialData
    })
    if (showImmediately) {
      if (isSettingsWindowReady) {
        if (settingsWindow.isMinimized()) {
          settingsWindow.restore()
        }
        if (!settingsWindow.isVisible()) {
          settingsWindow.show()
        }
        settingsWindow.focus()
      }
    }
    return { opened: showImmediately, reused: true }
  }

  let isLight = false
  try {
    const currentAppSettings = await readAppSettings()
    isLight = currentAppSettings?.appearance?.theme === 'atom-one-light'
  } catch {
    isLight = false
  }

  isSettingsWindowReady = false
  shouldShowSettingsWhenReady = showImmediately

  settingsWindow = new BrowserWindow({
    width: 920,
    height: 650,
    minWidth: 760,
    minHeight: 520,
    icon: getAppIconPath(),
    frame: false,
    show: false,
    title: 'Setelan — Silicon',
    backgroundColor: isLight ? '#FAFAFA' : '#282C34',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  settingsWindow.on('ready-to-show', () => {
    isSettingsWindowReady = true
    if (shouldShowSettingsWhenReady && settingsWindow && !settingsWindow.isDestroyed()) {
      settingsWindow.show()
      settingsWindow.focus()
    }
  })

  settingsWindow.on('close', () => {
    shouldShowSettingsWhenReady = false
  })

  settingsWindow.on('maximize', () => {
    settingsWindow?.webContents.send('window:maximized-changed', true)
  })

  settingsWindow.on('unmaximize', () => {
    settingsWindow?.webContents.send('window:maximized-changed', false)
  })

  settingsWindow.on('closed', () => {
    settingsWindow = null
    isSettingsWindowReady = false
    shouldShowSettingsWhenReady = false
  })

  attachNavigationGuards(settingsWindow)

  const queryParams = {
    window: 'settings',
    tab,
    workspace: workspacePath || '',
    workspaceName: workspaceName || ''
  }

  if (process.env['ELECTRON_RENDERER_URL']) {
    const url = new URL(process.env['ELECTRON_RENDERER_URL'])
    for (const [k, v] of Object.entries(queryParams)) {
      url.searchParams.set(k, v)
    }
    settingsWindow.loadURL(url.toString())
  } else {
    settingsWindow.loadFile(join(__dirname, '../renderer/index.html'), {
      query: queryParams
    })
  }

  return { opened: showImmediately, reused: false }
}

async function openSettingsWindow(options = {}) {
  return await ensureSettingsWindow({
    ...options,
    showImmediately: true
  })
}

app.whenReady().then(() => {
  if (isSquirrelStartupEvent) return
  // Window Controls IPC (berlaku untuk Main Window maupun Settings Window)
  ipcMain.handle('window:minimize', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender) || mainWindow
    win?.minimize()
  })

  ipcMain.handle('window:maximize', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender) || mainWindow
    if (!win) return false
    if (win.isMaximized()) {
      win.unmaximize()
      return false
    } else {
      win.maximize()
      return true
    }
  })

  ipcMain.handle('window:is-maximized', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender) || mainWindow
    return win ? win.isMaximized() : false
  })

  ipcMain.handle('window:close', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender) || mainWindow
    win?.close()
  })

  // System Fonts Detection via font-list (ter-cache di Main Process)
  ipcMain.handle('system:get-fonts', async (_event, forceRefresh = false) => {
    return await getSystemFontList(Boolean(forceRefresh))
  })

  // Application & Workspace Settings IPC
  ipcMain.handle('settings:open-window', async (_event, options = {}) => {
    return await openSettingsWindow(options)
  })

  ipcMain.handle('app:set-active-workspace', async (_event, payload = null) => {
    activeWorkspaceContext = {
      path: payload?.path || null,
      name: payload?.name || null
    }
    if (settingsWindow && !settingsWindow.isDestroyed()) {
      const initialData = await loadAllSettings(activeWorkspaceContext.path, {
        includeAiDetails: false
      })
      if (settingsWindow && !settingsWindow.isDestroyed()) {
        settingsWindow.webContents.send('settings:context-changed', {
          workspacePath: activeWorkspaceContext.path,
          workspaceName: activeWorkspaceContext.name,
          initialData
        })
      }
    }
    return activeWorkspaceContext
  })

  ipcMain.handle('settings:load', async (_event, workspacePath = null, options = {}) => {
    return await loadAllSettings(workspacePath, options || {})
  })

  ipcMain.handle('settings:load-ai-details', async (_event, workspacePath = null) => {
    return await loadSettingsAiDetails(workspacePath)
  })

  ipcMain.handle('settings:save', async (_event, payload) => {
    const result = await saveAllSettings(payload || {})
    if (payload?.workspacePath && result.workspaceSettings?.workspaceName) {
      activeWorkspaceContext = {
        path: payload.workspacePath,
        name: result.workspaceSettings.workspaceName
      }
      const recent = await readRecentWorkspaces()
      const targetIdx = recent.findIndex(
        (item) => item.path.toLowerCase() === payload.workspacePath.toLowerCase()
      )
      if (targetIdx !== -1) {
        recent[targetIdx] = {
          ...recent[targetIdx],
          name: result.workspaceSettings.workspaceName,
          description: result.workspaceSettings.description ?? recent[targetIdx].description
        }
        await fs.writeFile(getRecentWorkspacesFilePath(), JSON.stringify(recent, null, 2), 'utf-8')
        result.recent = recent
      }
    }
    const themeBg = result.appSettings?.appearance?.theme === 'atom-one-light' ? '#FAFAFA' : '#282C34'
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setBackgroundColor(themeBg)
      mainWindow.webContents.send('settings:applied', result)
    }
    if (settingsWindow && !settingsWindow.isDestroyed()) {
      settingsWindow.setBackgroundColor(themeBg)
    }
    return result
  })

  ipcMain.handle('settings:save-provider-key', async (_event, payload) => {
    const { providerId, apiKey = '' } = payload || {}
    return await saveProviderCredential(providerId, apiKey)
  })

  ipcMain.handle('settings:test-local-provider', async (_event, payload) => {
    const { providerId, baseUrl } = payload || {}
    return await testLocalProviderConnection(providerId, baseUrl)
  })

  const broadcastSkillsUpdated = (workspacePath, skills) => {
    if (!workspacePath || !Array.isArray(skills)) return
    const payload = { workspacePath, skills }
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('settings:skills-updated', payload)
    }
    if (settingsWindow && !settingsWindow.isDestroyed()) {
      settingsWindow.webContents.send('settings:skills-updated', payload)
    }
  }

  const focusMainWindowForTab = () => {
    shouldShowSettingsWhenReady = false
    if (settingsWindow && !settingsWindow.isDestroyed()) {
      settingsWindow.hide()
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      if (!mainWindow.isVisible()) mainWindow.show()
      mainWindow.focus()
      return true
    }
    return false
  }

  ipcMain.handle('settings:save-skill', async (_event, payload) => {
    const { workspacePath, skill } = payload || {}
    const skills = await saveWorkspaceSkill(workspacePath, skill)
    broadcastSkillsUpdated(workspacePath, skills)
    return skills
  })

  ipcMain.handle('settings:toggle-skill', async (_event, payload) => {
    const { workspacePath, skillId, enabled } = payload || {}
    const skills = await toggleWorkspaceSkill(workspacePath, skillId, enabled)
    broadcastSkillsUpdated(workspacePath, skills)
    return skills
  })

  ipcMain.handle('settings:delete-skill', async (_event, payload) => {
    const { workspacePath, skillId } = payload || {}
    const skills = await deleteWorkspaceSkill(workspacePath, skillId)
    broadcastSkillsUpdated(workspacePath, skills)
    return skills
  })

  ipcMain.handle('settings:read-skill-file', async (_event, payload) => {
    const { workspacePath, skillId } = payload || {}
    return await readWorkspaceSkillFile(workspacePath, skillId)
  })

  ipcMain.handle('settings:save-skill-file', async (_event, payload) => {
    const res = await saveWorkspaceSkillMarkdown(payload?.workspacePath, payload || {})
    if (payload?.workspacePath && Array.isArray(res?.skills)) {
      broadcastSkillsUpdated(payload.workspacePath, res.skills)
    }
    return res
  })

  ipcMain.handle('settings:open-skill-tab', async (_event, payload) => {
    const { workspacePath, skillId } = payload || {}
    if (!workspacePath || !skillId) return { ok: false }
    if (focusMainWindowForTab()) {
      mainWindow.webContents.send('settings:open-skill-tab', {
        workspacePath,
        skillId,
        isNew: false
      })
      return { ok: true }
    }
    return { ok: false }
  })

  ipcMain.handle('settings:create-skill-tab', async (_event, payload) => {
    const { workspacePath } = payload || {}
    const created = await createWorkspaceSkillFile(workspacePath)
    broadcastSkillsUpdated(workspacePath, created.skills)
    if (focusMainWindowForTab()) {
      mainWindow.webContents.send('settings:open-skill-tab', {
        workspacePath,
        skillId: created.skill.id,
        isNew: true
      })
      return { ok: true, skill: created.skill, skills: created.skills }
    }
    return { ok: false, skill: created.skill, skills: created.skills }
  })

  // Workspace Management IPC (FR-02-01, FR-02-02, FR-02-03, FR-02-04)
  ipcMain.handle('workspace:list-recent', async () => {
    return await readRecentWorkspaces()
  })

  ipcMain.handle('workspace:get-default-dir', () => {
    return app.getPath('documents') || app.getPath('home') || ''
  })

  ipcMain.handle('workspace:pick-directory', async (_event, title = 'Pilih Lokasi Folder Workspace') => {
    if (!mainWindow) return null
    const result = await dialog.showOpenDialog(mainWindow, {
      title,
      properties: ['openDirectory', 'createDirectory']
    })
    if (result.canceled || !result.filePaths.length) {
      return null
    }
    return result.filePaths[0]
  })

  ipcMain.handle('workspace:create', async (_event, payload) => {
    const { parentDir, name, description = '' } = payload || {}
    if (!parentDir || !name || !name.trim()) {
      throw new Error('Nama workspace dan lokasi direktori wajib diisi.')
    }
    const cleanName = assertSafeEntryName(name)
    const targetPath = await resolveSafeSubpath(parentDir, join(parentDir, cleanName), {
      allowRoot: false,
      blockHiddenApp: true
    })
    const created = await scaffoldWorkspaceStructure(targetPath, {
      name: cleanName,
      description: description.trim()
    })
    const recent = await saveRecentWorkspace(created)
    return {
      workspace: created,
      recent
    }
  })

  ipcMain.handle('workspace:open-dialog', async () => {
    if (!mainWindow) return null
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Buka Folder Workspace',
      properties: ['openDirectory', 'createDirectory']
    })
    if (result.canceled || !result.filePaths.length) {
      return null
    }
    const folderPath = result.filePaths[0]
    const workspaceName = basename(folderPath)
    const initialized = await scaffoldWorkspaceStructure(folderPath, {
      name: workspaceName
    })
    const recent = await saveRecentWorkspace(initialized)
    return {
      workspace: initialized,
      recent
    }
  })

  ipcMain.handle('workspace:open-path', async (_event, folderPath) => {
    if (!folderPath) {
      throw new Error('Path workspace tidak valid.')
    }
    const workspaceName = basename(folderPath)
    const initialized = await scaffoldWorkspaceStructure(folderPath, {
      name: workspaceName
    })
    const recent = await saveRecentWorkspace(initialized)
    return {
      workspace: initialized,
      recent
    }
  })

  ipcMain.handle('workspace:open-last', async () => {
    const list = await readRecentWorkspaces()
    for (const item of list) {
      const wsPath = item?.path
      if (!wsPath || !existsSync(wsPath)) continue
      try {
        if (!statSync(wsPath).isDirectory()) continue
      } catch {
        continue
      }
      const initialized = await scaffoldWorkspaceStructure(wsPath, {
        name: basename(wsPath)
      })
      const recent = await saveRecentWorkspace(initialized)
      return {
        workspace: initialized,
        recent
      }
    }
    return null
  })

  ipcMain.handle('workspace:save-session', async (_event, payload) => {
    const { workspacePath, session } = payload || {}
    return await writeWorkspaceSession(workspacePath, session)
  })

  ipcMain.on('workspace:save-session-sync', (event, payload) => {
    try {
      const { workspacePath, session } = payload || {}
      const clean = workspacePath ? sanitizeWorkspaceSession(session) : null
      if (clean) {
        mkdirSync(join(workspacePath, '.silicon'), { recursive: true })
        writeFileSync(getWorkspaceSessionFilePath(workspacePath), JSON.stringify(clean, null, 2), 'utf8')
        event.returnValue = { ok: true }
        return
      }
      event.returnValue = { ok: false }
    } catch {
      event.returnValue = { ok: false }
    }
  })

  ipcMain.handle('workspace:remove-recent', async (_event, targetPath) => {
    const list = await readRecentWorkspaces()
    const updated = list.filter((item) => item.path.toLowerCase() !== targetPath.toLowerCase())
    await fs.writeFile(getRecentWorkspacesFilePath(), JSON.stringify(updated, null, 2), 'utf-8')
    return updated
  })

  // Memuat data lengkap Workspace untuk halaman Graph View (File Tree tanpa .silicon + Graph Nodes/Links + Roadmaps)
  ipcMain.handle('workspace:load-data', async (_event, workspacePath) => {
    if (!workspacePath) {
      throw new Error('Path workspace wajib disertakan.')
    }
    await scaffoldWorkspaceStructure(workspacePath, {
      name: basename(workspacePath)
    })
    const [fileTree, graphData, session] = await Promise.all([
      readWorkspaceFileTree(workspacePath),
      buildWorkspaceGraphData(workspacePath),
      readWorkspaceSession(workspacePath)
    ])
    return {
      fileTree,
      ...graphData,
      session
    }
  })

  async function createFieldWithNotesInWorkspace({
    workspacePath,
    fieldName,
    model = DEFAULT_CLOUD_MODEL,
    thinkingLevel = 'Medium',
    roadmapPlan = null,
    requireMinimumNodes = 0,
    isEmpty = false,
    description = ''
  }) {
    if (!workspacePath || !fieldName || !fieldName.trim()) {
      throw new Error('Nama bidang yang ingin dipelajari wajib diisi.')
    }
    const cleanField = sanitizeFileName(fieldName.trim())
    const settingsPath = join(workspacePath, '.silicon', 'settings.json')
    let settings = {}
    if (existsSync(settingsPath)) {
      try {
        settings = JSON.parse(await fs.readFile(settingsPath, 'utf-8'))
      } catch {
        settings = {}
      }
    }
    const existingFields = Array.isArray(settings.fields) ? settings.fields : []
    const alreadyExists = existingFields.some(
      (f) => String(f || '').trim().toLowerCase() === cleanField.toLowerCase()
    )
    if (isEmpty && alreadyExists) {
      throw new Error(`Bidang "${cleanField}" sudah ada di workspace ini.`)
    }

    // Daftarkan & validasi roadmap terlebih dahulu sebelum mencatat bidang ke settings.json (Zero-Fallback)
    if (isEmpty) {
      await createEmptyFieldRoadmap(workspacePath, cleanField, description)
    } else {
      await saveFieldRoadmapFromPlan(workspacePath, cleanField, roadmapPlan, {
        requireMinimumNodes
      })
    }

    if (!alreadyExists) {
      existingFields.push(cleanField)
    }
    settings.fields = existingFields
    if (!isEmpty) {
      settings.aiDefaults = {
        model,
        thinkingLevel
      }
    }
    await fs.writeFile(settingsPath, JSON.stringify(settings, null, 2), 'utf-8')
    invalidateWorkspaceSettingsCache(workspacePath)

    const [fileTree, graphData] = await Promise.all([
      readWorkspaceFileTree(workspacePath),
      buildWorkspaceGraphData(workspacePath)
    ])
    return {
      createdField: cleanField,
      createdNotesCount: 0,
      fileTree,
      ...graphData
    }
  }

  async function createNoteInWorkspace({
    workspacePath,
    title,
    field = null,
    targetDirPath = null,
    parentDirPath = null,
    tags = [],
    links = [],
    summary = '',
    body = null,
    openIfExists = false,
    syncTitleToFileName = false
  }) {
    const created = await createNoteFile({
      workspacePath,
      title,
      field,
      targetDirPath,
      parentDirPath,
      tags,
      links,
      summary,
      body,
      openIfExists,
      syncTitleToFileName
    })

    const [fileTree, graphData] = await Promise.all([
      readWorkspaceFileTree(workspacePath),
      buildWorkspaceGraphData(workspacePath)
    ])
    return {
      createdNotePath: created.path,
      note: {
        path: created.path,
        relativePath: created.relativePath,
        fileName: created.fileName,
        title: created.title,
        content: created.content,
        existed: created.existed
      },
      fileTree,
      ...graphData
    }
  }

  const aiWorkspaceCallbacks = {
    createFieldWithNotes: createFieldWithNotesInWorkspace,
    createNote: createNoteInWorkspace,
    createPracticeFromAi: async (payload = {}) => {
      const wsPath = payload.workspacePath || activeWorkspaceContext.path
      const res = await createPracticeFromStructuredData({
        ...payload,
        workspacePath: wsPath
      })
      const [fileTree, graphData] = await Promise.all([
        readWorkspaceFileTree(wsPath),
        buildWorkspaceGraphData(wsPath)
      ])
      return {
        ...res,
        fileTree,
        ...graphData
      }
    },
    reloadWorkspaceData: async (workspacePath) => {
      const [fileTree, graphData] = await Promise.all([
        readWorkspaceFileTree(workspacePath),
        buildWorkspaceGraphData(workspacePath)
      ])
      return {
        fileTree,
        ...graphData
      }
    }
  }

  // Membuat Field (Bidang Ilmu) baru beserta klaster node awalnya (FR-02-04)
  ipcMain.handle('workspace:create-field', async (_event, payload) => {
    return await createFieldWithNotesInWorkspace(payload || {})
  })

  // Menghapus Field (Bidang Ilmu) beserta catatan, sumber, dan roadmap-nya
  ipcMain.handle('workspace:delete-field', async (_event, payload) => {
    const { workspacePath, fieldName } = payload || {}
    const wsPath = workspacePath || activeWorkspaceContext.path
    const deleted = await deleteFieldResources(wsPath, fieldName)
    const [fileTree, graphData] = await Promise.all([
      readWorkspaceFileTree(wsPath),
      buildWorkspaceGraphData(wsPath)
    ])
    return {
      ...deleted,
      fileTree,
      ...graphData
    }
  })

  // Membuat Node Catatan Markdown baru di dalam Workspace
  ipcMain.handle('workspace:create-note', async (_event, payload) => {
    return await createNoteInWorkspace(payload || {})
  })

  // Menyimpan pembaruan Roadmap untuk sebuah Bidang (progres, catatan subtopik, latihan soal/coding, sumber web)
  ipcMain.handle('workspace:save-roadmap', async (_event, payload) => {
    const { workspacePath, fieldName, roadmap } = payload || {}
    return await saveWorkspaceFieldRoadmap(workspacePath, fieldName, roadmap)
  })

  // Mengimpor file referensi eksternal langsung ke dalam workspace (bebas di root atau folder target)
  ipcMain.handle('workspace:import-source-files', async (_event, payload) => {
    const { workspacePath, fieldName, targetDirPath = null } = payload || {}
    if (!mainWindow || !workspacePath || !fieldName) return null
    const picked = await dialog.showOpenDialog(mainWindow, {
      title: `Impor File untuk ${fieldName}`,
      properties: ['openFile', 'multiSelections']
    })
    if (picked.canceled || !picked.filePaths.length) {
      return null
    }
    const importRes = await importFilesToFieldSources(
      workspacePath,
      fieldName,
      picked.filePaths,
      targetDirPath
    )
    const fileTree = await readWorkspaceFileTree(workspacePath)
    return {
      ...importRes,
      fileTree
    }
  })

  ipcMain.handle('workspace:save-ai-defaults', async (_event, payload) => {
    const { workspacePath, model, thinkingLevel } = payload || {}
    return await saveWorkspaceAiDefaults(workspacePath, { model, thinkingLevel })
  })

  // Membuka URL referensi web eksternal di browser default
  ipcMain.handle('workspace:open-external-url', async (_event, rawUrl) => {
    const safeUrl = parseSafeExternalUrl(rawUrl)
    if (!safeUrl) {
      return { ok: false }
    }
    await shell.openExternal(safeUrl)
    return { ok: true }
  })

  // AI Topic Creation & Topic-Linked Chat IPC
  ipcMain.handle('ai:list-models', async () => {
    return await detectAvailableModels()
  })

  ipcMain.handle('ai:create-thread', async (_event, payload) => {
    const { workspacePath, model, thinkingLevel, initialTitle, externalAgentId, mode } =
      payload || {}
    return await createTopicCreationThread(workspacePath, {
      model,
      thinkingLevel,
      initialTitle,
      externalAgentId,
      mode
    })
  })

  ipcMain.handle('ai:set-thread-agent', async (_event, payload) => {
    const { workspacePath, threadId, externalAgentId } = payload || {}
    return await setThreadAgent({ workspacePath, threadId, externalAgentId })
  })

  ipcMain.handle('ai:get-topic-thread', async (_event, payload) => {
    const { workspacePath, topicName, model, thinkingLevel, fieldNodes, externalAgentId } =
      payload || {}
    return await getOrCreateTopicThread(workspacePath, topicName, {
      model,
      thinkingLevel,
      fieldNodes,
      externalAgentId
    })
  })

  ipcMain.handle('ai:get-thread', async (_event, payload) => {
    const { workspacePath, threadId } = payload || {}
    return await readThread(workspacePath, threadId)
  })

  ipcMain.handle('ai:list-threads', async (_event, payload) => {
    const workspacePath = typeof payload === 'string' ? payload : payload?.workspacePath
    return await listWorkspaceThreads(workspacePath)
  })

  ipcMain.handle('ai:delete-thread', async (_event, payload) => {
    const { workspacePath, threadId } = payload || {}
    return await deleteWorkspaceThread(workspacePath, threadId)
  })

  ipcMain.handle('ai:rename-thread', async (_event, payload) => {
    const { workspacePath, threadId, title } = payload || {}
    return await renameWorkspaceThread(workspacePath, threadId, title)
  })

  ipcMain.handle('ai:send-message', async (event, payload) => {
    const {
      workspacePath,
      threadId,
      topicName,
      messageText,
      mentions,
      model,
      thinkingLevel,
      externalAgentId
    } = payload || {}
    return await sendChatMessage({
      workspacePath,
      threadId,
      topicName,
      messageText,
      mentions,
      model,
      thinkingLevel,
      externalAgentId,
      workspaceCallbacks: aiWorkspaceCallbacks,
      onProgress: (progressPayload) => {
        if (!event.sender.isDestroyed()) {
          event.sender.send('ai:chat-progress', progressPayload)
        }
      },
      onPermissionRequest: (permPayload) => {
        if (!event.sender.isDestroyed()) {
          event.sender.send('ai:acp-permission-request', permPayload)
        }
      },
      onAuthProgress: (authPayload) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('acp:auth-progress', authPayload)
        }
        if (settingsWindow && !settingsWindow.isDestroyed()) {
          settingsWindow.webContents.send('acp:auth-progress', authPayload)
        }
      }
    })
  })

  ipcMain.handle('ai:answer-question', async (event, payload) => {
    const {
      workspacePath,
      threadId,
      toolCallId,
      answerText,
      answerKey,
      model,
      thinkingLevel,
      externalAgentId
    } = payload || {}
    return await answerPendingQuestion({
      workspacePath,
      threadId,
      toolCallId,
      answerText,
      answerKey,
      model,
      thinkingLevel,
      externalAgentId,
      workspaceCallbacks: aiWorkspaceCallbacks,
      onProgress: (progressPayload) => {
        if (!event.sender.isDestroyed()) {
          event.sender.send('ai:chat-progress', progressPayload)
        }
      },
      onPermissionRequest: (permPayload) => {
        if (!event.sender.isDestroyed()) {
          event.sender.send('ai:acp-permission-request', permPayload)
        }
      },
      onAuthProgress: (authPayload) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('acp:auth-progress', authPayload)
        }
        if (settingsWindow && !settingsWindow.isDestroyed()) {
          settingsWindow.webContents.send('acp:auth-progress', authPayload)
        }
      }
    })
  })

  ipcMain.handle('ai:cancel-turn', async (_event, payload) => {
    const { workspacePath, threadId, agentId } = payload || {}
    const results = []
    if (threadId) {
      results.push(cancelActiveChatTurn(workspacePath, threadId))
    }
    if (agentId) {
      try {
        results.push(await cancelActiveAcpTurn(agentId, workspacePath, threadId))
      } catch {
        // ignore ACP cancellation errors
      }
    }
    return {
      ok: results.some((r) => r?.ok || r?.cancelled),
      results
    }
  })

  ipcMain.handle('ai:confirm-topic-plan', async (_event, payload) => {
    const { workspacePath, threadId, fieldNameOverride, model, thinkingLevel } = payload || {}
    return await confirmAndLinkTopicFromThread({
      workspacePath,
      threadId,
      fieldNameOverride,
      model,
      thinkingLevel,
      workspaceCallbacks: aiWorkspaceCallbacks
    })
  })

  // Agent Client Protocol (ACP) Registry & External Agent IPC
  const broadcastAcpAgentsUpdated = (installed) => {
    if (!Array.isArray(installed)) return
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('acp:agents-updated', installed)
    }
    if (settingsWindow && !settingsWindow.isDestroyed()) {
      settingsWindow.webContents.send('acp:agents-updated', installed)
    }
  }

  ipcMain.handle('acp:open-registry-tab', () => {
    shouldShowSettingsWhenReady = false
    if (settingsWindow && !settingsWindow.isDestroyed()) {
      settingsWindow.hide()
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      if (!mainWindow.isVisible()) mainWindow.show()
      mainWindow.focus()
      mainWindow.webContents.send('acp:open-registry-tab')
      return { ok: true }
    }
    return { ok: false }
  })

  ipcMain.handle('acp:fetch-registry', async (_event, payload) => {
    const { registryUrlOverride = '', forceRefresh = false } = payload || {}
    return await fetchAcpRegistry({ registryUrlOverride, forceRefresh })
  })

  ipcMain.handle('acp:list-installed', async () => {
    return await listInstalledAcpAgents()
  })

  const broadcastAcpInstallProgress = (progressPayload) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('acp:install-progress', progressPayload)
    }
    if (settingsWindow && !settingsWindow.isDestroyed()) {
      settingsWindow.webContents.send('acp:install-progress', progressPayload)
    }
  }

  ipcMain.handle('acp:install', async (_event, agentManifest) => {
    const res = await installAcpAgent(agentManifest, {
      onProgress: broadcastAcpInstallProgress
    })
    broadcastAcpAgentsUpdated(res.installed)
    return res
  })

  ipcMain.handle('acp:cancel-install', (_event, agentId) => {
    return cancelAcpInstall(agentId)
  })

  const broadcastActiveSettings = (appSettings) => {
    const payload = { appSettings }
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('settings:applied', payload)
    }
    if (settingsWindow && !settingsWindow.isDestroyed()) {
      settingsWindow.webContents.send('settings:applied', payload)
    }
  }

  ipcMain.handle('acp:set-active-agent', async (_event, agentId = null) => {
    const appSettings = await setActiveAcpAgentId(agentId || null)
    broadcastActiveSettings(appSettings)
    return {
      ok: true,
      activeAgentId: appSettings?.ai?.acp?.activeAgentId || null,
      appSettings
    }
  })

  ipcMain.handle('acp:uninstall', async (_event, agentId) => {
    const res = await uninstallAcpAgent(agentId)
    const currentSettings = await readAppSettings()
    if (currentSettings?.ai?.acp?.activeAgentId === agentId) {
      const nextSettings = await setActiveAcpAgentId(null)
      broadcastActiveSettings(nextSettings)
    }
    broadcastAcpAgentsUpdated(res.installed)
    return res
  })

  ipcMain.handle('acp:set-enabled', async (_event, payload) => {
    const { agentId, enabled } = payload || {}
    const res = await setAcpAgentEnabled(agentId, enabled)
    if (!enabled) {
      const currentSettings = await readAppSettings()
      if (currentSettings?.ai?.acp?.activeAgentId === agentId) {
        const nextSettings = await setActiveAcpAgentId(null)
        broadcastActiveSettings(nextSettings)
      }
    }
    broadcastAcpAgentsUpdated(res.installed)
    return res
  })

  ipcMain.handle('acp:save-env', async (_event, payload) => {
    const { agentId, customEnv } = payload || {}
    const res = await saveAcpAgentEnv(agentId, customEnv)
    if (res?.installed) {
      broadcastAcpAgentsUpdated(res.installed)
    }
    return res
  })

  const broadcastAcpAuthProgress = (authPayload) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('acp:auth-progress', authPayload)
    }
    if (settingsWindow && !settingsWindow.isDestroyed()) {
      settingsWindow.webContents.send('acp:auth-progress', authPayload)
    }
  }

  ipcMain.handle('acp:test-agent', async (_event, payload) => {
    const { agentId, workspacePath = null } = payload || {}
    const res = await testAcpAgentConnection(agentId, workspacePath || activeWorkspaceContext.path)
    if (res?.installed) {
      broadcastAcpAgentsUpdated(res.installed)
    }
    return res
  })

  ipcMain.handle('acp:list-models', async (_event, payload) => {
    const { agentId, workspacePath = null, forceRefresh = false } = payload || {}
    const res = await fetchAcpAgentModels({
      agentId,
      workspacePath: workspacePath || activeWorkspaceContext.path,
      forceRefresh: Boolean(forceRefresh)
    })
    if (res?.installed) {
      broadcastAcpAgentsUpdated(res.installed)
    }
    return res
  })

  ipcMain.handle('acp:set-preferred-model', async (_event, payload) => {
    const { agentId, model, thinkingLevel } = payload || {}
    const res = await setAcpAgentPreferredModel(agentId, { model, thinkingLevel })
    if (res?.installed) {
      broadcastAcpAgentsUpdated(res.installed)
    }
    return res
  })

  ipcMain.handle('acp:authenticate', async (_event, payload) => {
    const {
      agentId,
      methodId = 'oauth-personal',
      workspacePath = null,
      forceRelogin = false
    } = payload || {}
    const res = await authenticateAcpAgent({
      agentId,
      methodId,
      workspacePath: workspacePath || activeWorkspaceContext.path,
      forceRelogin,
      onAuthProgress: broadcastAcpAuthProgress
    })
    if (res?.installed) {
      broadcastAcpAgentsUpdated(res.installed)
    }
    return res
  })

  ipcMain.handle('acp:cancel-auth', (_event, agentId) => {
    return cancelAcpAuthentication(agentId)
  })

  ipcMain.handle('acp:logout', async (_event, payload) => {
    const { agentId, workspacePath = null } = payload || {}
    const res = await logoutAcpAgent({
      agentId,
      workspacePath: workspacePath || activeWorkspaceContext.path
    })
    if (res?.installed) {
      broadcastAcpAgentsUpdated(res.installed)
    }
    return res
  })

  ipcMain.handle('acp:open-auth-url', async (_event, rawUrl) => {
    const safeUrl = parseSafeExternalUrl(rawUrl)
    if (!safeUrl) {
      return { ok: false, message: 'URL autentikasi tidak valid.' }
    }
    await shell.openExternal(safeUrl)
    return { ok: true }
  })

  ipcMain.handle('acp:respond-permission', async (_event, payload) => {
    const {
      requestId,
      outcome,
      optionId,
      workspacePath,
      threadId,
      permissionTitle,
      permissionOptions,
      selectedLabel
    } = payload || {}
    const res = resolveAcpPermission(requestId, { outcome, optionId })
    if (workspacePath && threadId) {
      try {
        await recordPermissionDecision({
          workspacePath,
          threadId,
          title: permissionTitle || 'Konfirmasi Izin Agen',
          options: Array.isArray(permissionOptions) ? permissionOptions : [],
          selectedOptionId: optionId || '',
          selectedLabel: selectedLabel || (outcome === 'cancelled' ? 'Dibatalkan' : ''),
          outcome: outcome || 'selected'
        })
      } catch {
        // Jangan gagalkan respons izin bila penyimpanan riwayat gagal
      }
    }
    return res
  })

  ipcMain.handle('acp:cancel-turn', async (_event, payload) => {
    const { agentId, workspacePath, threadId } = payload || {}
    return await cancelActiveAcpTurn(agentId, workspacePath, threadId)
  })

  // Membuka atau membuat catatan berdasarkan judul/bidang (untuk tautan wikilink & roadmap)
  ipcMain.handle('workspace:open-or-create-note', async (_event, payload) => {
    return await createNoteInWorkspace({
      ...(payload || {}),
      openIfExists: true
    })
  })

  // Membaca isi file catatan Markdown
  ipcMain.handle('workspace:read-note', async (_event, filePathOrPayload) => {
    const payload =
      typeof filePathOrPayload === 'string'
        ? { filePath: filePathOrPayload, workspacePath: activeWorkspaceContext.path }
        : filePathOrPayload || {}
    const wsPath = payload.workspacePath || activeWorkspaceContext.path
    if (!wsPath) {
      throw new Error('Workspace aktif tidak tersedia.')
    }
    return await readNoteFile({
      workspacePath: wsPath,
      filePath: payload.filePath
    })
  })

  // Menyimpan pembaruan isi file catatan Markdown dan menyinkronkan pohon folder & graf
  ipcMain.handle('workspace:save-note', async (_event, payload) => {
    const { workspacePath, filePath, content, newTitle = null, renameFile = false } = payload || {}
    const wsPath = workspacePath || activeWorkspaceContext.path
    const saved = await saveNoteFile({
      workspacePath: wsPath,
      filePath,
      content,
      newTitle,
      renameFile
    })
    const [fileTree, graphData] = await Promise.all([
      readWorkspaceFileTree(wsPath),
      buildWorkspaceGraphData(wsPath)
    ])
    return {
      note: saved,
      fileTree,
      ...graphData
    }
  })

  // Menghapus file catatan Markdown dari workspace
  ipcMain.handle('workspace:delete-note', async (_event, payload) => {
    const { workspacePath, filePath } = payload || {}
    const wsPath = workspacePath || activeWorkspaceContext.path
    const deleted = await deleteNoteFile({
      workspacePath: wsPath,
      filePath
    })
    const [fileTree, graphData] = await Promise.all([
      readWorkspaceFileTree(wsPath),
      buildWorkspaceGraphData(wsPath)
    ])
    return {
      ...deleted,
      fileTree,
      ...graphData
    }
  })

  // Memindahkan file atau folder di dalam pohon file workspace (Drag & Drop)
  ipcMain.handle('workspace:move-entry', async (_event, payload) => {
    const { workspacePath, sourcePath, targetDirPath } = payload || {}
    const wsPath = workspacePath || activeWorkspaceContext.path
    const moved = await moveWorkspaceEntry({
      workspacePath: wsPath,
      sourcePath,
      targetDirPath
    })
    const [fileTree, graphData] = await Promise.all([
      readWorkspaceFileTree(wsPath),
      buildWorkspaceGraphData(wsPath)
    ])
    return {
      ...moved,
      fileTree,
      ...graphData
    }
  })

  // Mengubah nama file atau folder di dalam pohon file workspace
  ipcMain.handle('workspace:rename-entry', async (_event, payload) => {
    const { workspacePath, targetPath, newName } = payload || {}
    const wsPath = workspacePath || activeWorkspaceContext.path
    const renamed = await renameWorkspaceEntry({
      workspacePath: wsPath,
      targetPath,
      newName
    })
    const [fileTree, graphData] = await Promise.all([
      readWorkspaceFileTree(wsPath),
      buildWorkspaceGraphData(wsPath)
    ])
    return {
      ...renamed,
      fileTree,
      ...graphData
    }
  })

  // Menghapus file atau folder di dalam pohon file workspace
  ipcMain.handle('workspace:delete-entry', async (_event, payload) => {
    const { workspacePath, targetPath } = payload || {}
    const wsPath = workspacePath || activeWorkspaceContext.path
    const deleted = await deleteWorkspaceEntry({
      workspacePath: wsPath,
      targetPath
    })
    const [fileTree, graphData] = await Promise.all([
      readWorkspaceFileTree(wsPath),
      buildWorkspaceGraphData(wsPath)
    ])
    return {
      ...deleted,
      fileTree,
      ...graphData
    }
  })

  // Menduplikasi file di dalam pohon file workspace
  ipcMain.handle('workspace:duplicate-file', async (_event, payload) => {
    const { workspacePath, filePath } = payload || {}
    const wsPath = workspacePath || activeWorkspaceContext.path
    const duplicated = await duplicateWorkspaceFile({
      workspacePath: wsPath,
      filePath
    })
    const [fileTree, graphData] = await Promise.all([
      readWorkspaceFileTree(wsPath),
      buildWorkspaceGraphData(wsPath)
    ])
    return {
      ...duplicated,
      fileTree,
      ...graphData
    }
  })

  // Membuat folder baru di dalam pohon file workspace
  ipcMain.handle('workspace:create-folder', async (_event, payload) => {
    const { workspacePath, parentDirPath, folderName } = payload || {}
    const wsPath = workspacePath || activeWorkspaceContext.path
    const created = await createWorkspaceFolder({
      workspacePath: wsPath,
      parentDirPath,
      folderName
    })
    const [fileTree, graphData] = await Promise.all([
      readWorkspaceFileTree(wsPath),
      buildWorkspaceGraphData(wsPath)
    ])
    return {
      ...created,
      fileTree,
      ...graphData
    }
  })

  // Membuka lokasi file/folder di File Explorer / Finder sistem
  ipcMain.handle('workspace:reveal-in-explorer', async (_event, payload) => {
    const { workspacePath, targetPath } = payload || {}
    const wsPath = workspacePath || activeWorkspaceContext.path
    const safePath = await resolveSafeWorkspacePath(wsPath, targetPath, { allowRoot: true })
    if (!existsSync(safePath)) {
      throw new Error('File atau folder tidak ditemukan.')
    }
    shell.showItemInFolder(safePath)
    return { ok: true }
  })

  // Membuka file menggunakan aplikasi default sistem operasi
  ipcMain.handle('workspace:open-in-default-app', async (_event, payload) => {
    const { workspacePath, filePath } = payload || {}
    const wsPath = workspacePath || activeWorkspaceContext.path
    const safePath = await resolveSafeWorkspacePath(wsPath, filePath, { allowRoot: false })
    if (!existsSync(safePath)) {
      throw new Error('File tidak ditemukan.')
    }
    const errMsg = await shell.openPath(safePath)
    if (errMsg) {
      throw new Error(errMsg)
    }
    return { ok: true }
  })

  // =========================================================================
  // Practice (Latihan Soal & Latihan Coding) IPC
  // =========================================================================
  const serializePracticeError = (err) => ({
    message: err?.message || 'Terjadi kesalahan saat memproses latihan.',
    code: err?.code || 'PRACTICE_ERROR',
    needsSettings: Boolean(err?.needsSettings),
    isRateLimit: Boolean(err?.isRateLimit)
  })

  ipcMain.handle('practice:list', async (_event, workspacePath) => {
    const wsPath = workspacePath || activeWorkspaceContext.path
    return await listPracticeItems(wsPath)
  })

  ipcMain.handle('practice:read', async (_event, payload) => {
    const { workspacePath, filePath } = payload || {}
    const wsPath = workspacePath || activeWorkspaceContext.path
    return await readPracticeItem(wsPath, filePath)
  })

  ipcMain.handle('practice:delete', async (_event, payload) => {
    const { workspacePath, filePath } = payload || {}
    const wsPath = workspacePath || activeWorkspaceContext.path
    const deleted = await deletePracticeItem(wsPath, filePath)
    const [list, fileTree] = await Promise.all([
      listPracticeItems(wsPath),
      readWorkspaceFileTree(wsPath)
    ])
    return {
      ok: true,
      ...deleted,
      list,
      fileTree
    }
  })

  ipcMain.handle('practice:generate-questions', async (_event, payload) => {
    const wsPath = payload?.workspacePath || activeWorkspaceContext.path
    try {
      const res = await generateQuestionPractice({
        ...(payload || {}),
        workspacePath: wsPath
      })
      const fileTree = await readWorkspaceFileTree(wsPath)
      return { ok: true, ...res, fileTree }
    } catch (err) {
      return { ok: false, error: serializePracticeError(err) }
    }
  })

  ipcMain.handle('practice:generate-coding', async (_event, payload) => {
    const wsPath = payload?.workspacePath || activeWorkspaceContext.path
    try {
      const res = await generateCodingPractice({
        ...(payload || {}),
        workspacePath: wsPath
      })
      const fileTree = await readWorkspaceFileTree(wsPath)
      return { ok: true, ...res, fileTree }
    } catch (err) {
      return { ok: false, error: serializePracticeError(err) }
    }
  })

  ipcMain.handle('practice:evaluate-question', async (_event, payload) => {
    const wsPath = payload?.workspacePath || activeWorkspaceContext.path
    try {
      const res = await evaluateQuestionAnswer({
        ...(payload || {}),
        workspacePath: wsPath
      })
      return { ok: true, ...res }
    } catch (err) {
      return { ok: false, error: serializePracticeError(err) }
    }
  })

  ipcMain.handle('practice:reset-question', async (_event, payload) => {
    const wsPath = payload?.workspacePath || activeWorkspaceContext.path
    const res = await resetQuestionAnswer({
      ...(payload || {}),
      workspacePath: wsPath
    })
    return { ok: true, ...res }
  })

  ipcMain.handle('practice:save-coding-draft', async (_event, payload) => {
    const wsPath = payload?.workspacePath || activeWorkspaceContext.path
    return await saveCodingDraft({
      ...(payload || {}),
      workspacePath: wsPath
    })
  })

  ipcMain.handle('practice:switch-coding-language', async (_event, payload) => {
    const wsPath = payload?.workspacePath || activeWorkspaceContext.path
    try {
      const res = await switchCodingLanguage({
        ...(payload || {}),
        workspacePath: wsPath
      })
      const fileTree = await readWorkspaceFileTree(wsPath)
      return { ok: true, ...res, fileTree }
    } catch (err) {
      return { ok: false, error: serializePracticeError(err) }
    }
  })

  ipcMain.handle('practice:evaluate-bug-identification', async (_event, payload) => {
    const wsPath = payload?.workspacePath || activeWorkspaceContext.path
    try {
      const res = await evaluateDebuggingIdentification({
        ...(payload || {}),
        workspacePath: wsPath
      })
      return { ok: true, ...res }
    } catch (err) {
      return { ok: false, error: serializePracticeError(err) }
    }
  })

  ipcMain.handle('practice:run-coding-tests', async (_event, payload) => {
    const wsPath = payload?.workspacePath || activeWorkspaceContext.path
    return await runCodingTests({
      ...(payload || {}),
      workspacePath: wsPath
    })
  })

  ipcMain.handle('practice:submit-coding', async (_event, payload) => {
    const wsPath = payload?.workspacePath || activeWorkspaceContext.path
    try {
      const res = await submitCodingSolution({
        ...(payload || {}),
        workspacePath: wsPath
      })
      return { ok: true, ...res }
    } catch (err) {
      return { ok: false, error: serializePracticeError(err) }
    }
  })

  createWindow()

  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('before-quit', () => {
  isAppQuitting = true
  disposeAllAcpClients()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

> [← Indeks Dokumentasi](./README.md) · **01 — Arsitektur Electron & Keamanan** · [Berikutnya: 02 — Workspace & Graf Pemahaman →](./02-workspace-and-knowledge-graph.md)

# 01 — Arsitektur Electron, Multi-Window, IPC, & Keamanan

Dokumen ini menjelaskan fondasi desktop **Silicon**: bagaimana aplikasi memisahkan antarmuka dari akses sistem file, mengelola dua jendela frameless secara konsisten, mengamankan komunikasi IPC `window.api`, melindungi file lokal dari *path traversal* dan korupsi data, serta mengemas rilis produksi yang terkunci dengan Electron Fuses.

---

## Ringkasan untuk Pengguna

- **Cepat & Responsif:** Antarmuka dibangun dengan Svelte 5 (*Runes*) dan *code-splitting* on-demand sehingga aplikasi terbuka ringan tanpa memuat modul berat (seperti Monaco Editor atau Prettier) sebelum dibutuhkan.
- **Jendela Setelan Terpisah:** Membuka Setelan (`Ctrl + ,`) memunculkan jendela tersendiri yang langsung menyinkronkan tema, tipografi, pintasan keyboard, CLI tools, dan konfigurasi AI ke jendela utama secara *real-time*.
- **Aman untuk Data Lokal Anda:** Seluruh catatan disimpan dengan penulisan atomik (*atomic write*) agar tidak rusak saat aplikasi ditutup mendadak, dan Silicon tidak pernah mengizinkan skrip dari catatan atau tautan eksternal mengakses file di luar workspace Anda.

---

## 1. Pemisahan Proses & Batas Keamanan

Silicon menggunakan model keamanan ketat Electron dengan tiga lapisan terisolasi:

```mermaid
flowchart TB
  subgraph Renderer["Renderer Process (Untrusted UI Layer | sandbox: true)"]
    MainUI["Main Window (App.svelte -> WorkspaceGraphView.svelte)"]
    SettingsUI["Settings Window (SettingsWindow.svelte)"]
  end

  subgraph Preload["Preload Bridge (src/preload/index.js | contextIsolation: true)"]
    API["window.api (7 Namespaces Tervalidasi)"]
  end

  subgraph Main["Main Process (Trusted Authority | src/main/)"]
    WinMgr["ipc/windowManager.js & ipc/workspaceState.js"]
    Routers["ipc/workspaceIpc | settingsIpc | practiceIpc | aiAcpIpc"]
    Guards["utils/pathGuard.js + utils/atomicFile.js + safeStorage"]
  end

  subgraph OS["Sistem Operasi & Disk"]
    FS["Workspace Dir & userData"]
    Shell["Browser Eksternal (http/https saja)"]
  end

  MainUI -->|"Invoke / Event"| API
  SettingsUI -->|"Invoke / Event"| API
  API -->|"ipcRenderer -> ipcMain"| WinMgr
  WinMgr -->|"Cek Otoritas workspacePath"| Routers
  Routers --> Guards
  Guards --> FS
  Routers -->|"URL Tervalidasi"| Shell
```

| Lapisan | Lokasi Sumber | Tanggung Jawab Utama |
| :--- | :--- | :--- |
| **Main Process** | `src/main/` | Node.js + Electron 33. Otoritas tunggal filesystem & `workspacePath`, lifecycle multi-window, enkripsi kredensial (`safeStorage`), layanan workspace/catatan/roadmap/practice/CLI/AI/ACP/MCP. |
| **Preload Bridge** | `src/preload/index.js` | Berjalan dengan `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`. Mengekspos `window.api` melalui `contextBridge.exposeInMainWorld`. |
| **Renderer Process** | `src/renderer/src/` | Svelte 5 (100% Runes) + Tailwind CSS v3 + Lucide Icons. Tidak memiliki akses Node.js langsung; seluruh operasi I/O melewati `window.api`. |

---

## 2. Lifecycle Multi-Window & State Machine

Aplikasi mengelola dua jendela **frameless** (`frame: false`) melalui `src/main/ipc/windowManager.js` dan `src/renderer/src/main.js`:

1. **`mainWindow`** (`minWidth: 920`, `minHeight: 620`):
   - Merender `App.svelte` (layar Welcome, pembuatan workspace, dan shell workspace utama `WorkspaceGraphView.svelte`).
   - Geometri jendela dipulihkan dari `userData/window-state.json` dengan validasi visibilitas lintas monitor (`screen.getAllDisplays()`) dan `win.getNormalBounds()`.
   - Penutupan `mainWindow` otomatis menghancurkan `settingsWindow`, melakukan *flush* sinkron bounds jendela, dan saat `app.on('before-quit')` memanggil `disposeAllAcpClients()` untuk menghentikan seluruh subprocess ACP & server HTTP MCP lokal.
2. **`settingsWindow`** (`920×650`, `minWidth: 760`, `minHeight: 520`):
   - Memuat `SettingsWindow.svelte` melalui parameter query `?window=settings&tab=...&workspace=...&workspaceName=...`.
   - Perubahan dari jendela Setelan disiarkan kembali ke `mainWindow` lewat event IPC (`settings:applied`, `settings:context-changed`, `settings:skills-updated`, `settings:open-skill-tab`, dan `acp:agents-updated`).

Untuk mencegah *race condition* (misalnya membuka Setelan dua kali berturut-turut atau berpindah workspace saat jendela sedang dimuat), `settingsWindow` dikelola oleh **state machine eksplisit** `settingsWinState` dengan `createPromise` lock dan `pendingContextPayload`:

```mermaid
stateDiagram-v2
  [*] --> closed
  closed --> creating : "openSettingsWindow()"
  creating --> loading : "BrowserWindow dibuat"
  creating --> closed : "Error pembuatan"
  loading --> ready : "ready-to-show / did-finish-load"
  loading --> loading : "Context berubah -> simpan pendingContextPayload"
  ready --> ready : "Focus / kirim context-changed & flush pending"
  ready --> closed : "User tutup jendela / mainWindow ditutup"
  loading --> closed : "Ditutup sebelum siap"
```

### Navigation Guards & Content Security Policy
- `attachNavigationGuards()` dipasang pada kedua `BrowserWindow`:
  - `setWindowOpenHandler`: selalu menolak pembuatan window baru (`{ action: 'deny' }`) dan hanya membuka URL berprotokol `http:` atau `https:` di browser eksternal via `shell.openExternal`.
  - `will-navigate` & `will-redirect`: memblokir navigasi keluar dari origin aplikasi / `index.html` renderer.
- `src/renderer/index.html` menerapkan CSP ketat:
  `default-src 'self'; script-src 'self'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: https:; media-src 'self' data: https:; object-src 'none'; base-uri 'self'; form-action 'none'`.

---

## 3. Kontrak IPC (`window.api`)

Seluruh komunikasi Renderer ↔ Main dikelompokkan dalam **7 namespace** pada `src/preload/index.js` dan ditangani oleh router modular di `src/main/ipc/`:

| Namespace | Router Main | Ringkasan Channel Utama | Event Stream / Broadcast |
| :--- | :--- | :--- | :--- |
| `window` | `windowManager.js` | `minimize`, `maximize`, `isMaximized`, `close` | `onMaximizedChanged` |
| `system` | `settingsIpc.js` | `getFonts`, `detectCliTools`, `probeCliCommand`, `pickCliExecutable` | — |
| `settings` | `settingsIpc.js` | `openWindow`, `load`, `loadAiDetails`, `save`, CRUD & editor `SKILL.md` (`saveSkill`, `toggleSkill`, `deleteSkill`, `resetSkill`, `readSkillFile`, `saveSkillFile`, `openSkillTab`, `createSkillTab`) | `onOpenSkillTab`, `onSkillsUpdated`, `onApplied`, `onContextChanged` |
| `workspace` | `workspaceIpc.js` | `setActive`, `listRecent`, `getDefaultDir`, `pickDirectory`, `create`, `openDialog`, `openPath`, `openLast`, `saveSession`, `saveSessionSync`, `removeRecent`, `loadData`, Field CRUD (`createField`, `renameField`, `deleteField`), Note/File/Folder CRUD, `readAsset`, `resolveLink`, `saveRoadmap`, `saveAiDefaults`, `importSourceFiles`, `openExternalUrl`, `revealInExplorer`, `openInDefaultApp` | — |
| `practice` | `practiceIpc.js` | `list`, `read`, `delete`, `generateQuestions`, `generateCoding`, `evaluateQuestion`, `resetQuestion`, `saveCodingDraft`, `switchCodingLanguage`, `evaluateBugIdentification`, `runCodingTests`, `submitCoding` | — |
| `ai` | `aiAcpIpc.js` | `listModels`, Thread CRUD (`createThread`, `setThreadAgent`, `getTopicThread`, `listThreads`, `getThread`, `deleteThread`, `renameThread`), `sendMessage`, `cancelTurn`, `answerQuestion`, `confirmTopicPlan`, `appendCodingReview` | `onProgress` (`ai:chat-progress`) |
| `acp` | `aiAcpIpc.js` | `openRegistryTab`, `fetchRegistry`, `listInstalled`, `install`, `cancelInstall`, `uninstall`, `setEnabled`, `setActiveAgent`, `saveEnv`, `testAgent`, `listModels`, `setPreferredModel`, `authenticate`, `cancelAuth`, `logout`, `openAuthUrl`, `respondPermission`, `cancelTurn` | `onOpenRegistryTab`, `onInstallProgress`, `onAuthProgress`, `onPermissionRequest`, `onAgentsUpdated` |

---

## 4. Otorisasi Workspace, Path Guard, & Atomic I/O

Main Process tidak pernah mempercayai `workspacePath` mentah dari Renderer. Setiap permintaan file melewati alur verifikasi berlapis:

```mermaid
sequenceDiagram
  participant UI as Renderer (window.api)
  participant Auth as workspaceState.js
  participant Guard as utils/pathGuard.js
  participant Lock as utils/atomicFile.js
  participant Disk as Local Filesystem

  UI->>Auth: IPC request (workspacePath, relativeTarget)
  Auth->>Auth: assertAuthorizedWorkspacePath() vs allowlist
  Auth->>Guard: resolveSafeWorkspacePath(root, relativeTarget)
  Guard->>Guard: Cek null byte, NTFS ADS (:), .silicon/, cross-drive
  Guard->>Disk: fs.realpath() + fs.lstat() (anti dangling symlink)
  Disk-->>Guard: Canonical path terverifikasi
  Guard-->>Lock: Safe absolute path
  Lock->>Lock: withFileLock(path) [AsyncLocalStorage re-entrant mutex]
  Lock->>Disk: Tulis .tmp.<pid>.<ts>.<nonce> -> fs.rename() (retry 5x Windows)
  Disk-->>UI: Sukses / Error terstruktur
```

### Detail Pertahanan Filesystem
1. **Otorisasi `workspacePath` (`src/main/ipc/workspaceState.js`):**
   - Menyimpan `activeWorkspaceContext = { path, name }` dengan counter monotonik `workspaceContextEpoch`.
   - Mengelola allowlist `authorizedWorkspacePaths` (diisi dari `recent-workspaces.json`, `workspace:open-dialog`, dan `workspace:create`) serta `authorizedParentDirs`.
   - `workspace:open-in-default-app` memverifikasi `stat.isFile()` dan memblokir 29 ekstensi executable/script OS (`BLOCKED_DEFAULT_APP_EXTENSIONS`: `.exe`, `.bat`, `.cmd`, `.ps1`, `.vbs`, `.js`, `.msi`, `.sh`, `.dll`, `.lnk`, dll.).
2. **Path Guard Terpusat (`src/main/utils/pathGuard.js`):**
   - **Resolusi Kanonis (`fs.realpath`):** Mencegah symlink escape & NTFS junction escape.
   - **Anti Dangling-Symlink Write-Escape:** Saat `fs.realpath` melempar `ENOENT`/`ENOTDIR`, guard menjalankan `fs.lstat()` pada segmen yang hilang dan langsung menolak jika `isSymbolicLink()` bernilai `true`.
   - **Anti Cross-Drive Windows & Traversal:** Menghitung `rel = path.relative(realRoot, realTarget)` lalu menolak jika `path.isAbsolute(rel)`, pola drive-relative `^[a-zA-Z]:`, `..`, atau null byte (`\0`).
   - **Anti NTFS Alternate Data Streams (ADS):** Menolak karakter `:` pada segmen path relatif.
   - **Isolasi `.silicon/`:** `isHiddenAppPath()` menormalisasi segmen path secara *case-insensitive* sambil menghapus trailing dot/spasi NTFS (sehingga `.SILICON`, `./.silicon/`, dan `.silicon.` tetap diblokir).
   - **Validasi Nama Entry:** Menolak nama perangkat cadangan Windows (`CON`, `PRN`, `AUX`, `NUL`, `COM1`–`9`, `LPT1`–`9`).
3. **Atomic Persistence (`src/main/utils/atomicFile.js`):**
   - `withFileLock(filePath, fn)` menyediakan async mutex per file (*case-insensitive* di Windows) yang mendukung re-entrancy via `AsyncLocalStorage`.
   - `writeFileAtomic` / `writeJsonAtomic` menulis ke file sementara di direktori yang sama lalu melakukan `fs.rename()` dengan hingga 5 kali retry untuk error file-locking Windows (`EPERM`/`EBUSY`/`EACCES`).

---

## 5. Tata Letak Penyimpanan Lokal

### A. Global App Storage (`app.getPath('userData')`)
*(Pada startup, `migrateLegacyUserDataSync()` memigrasikan file dari folder lama `notebook-se-learning-app` apabila ada.)*

| Berkas / Folder | Isi & Catatan Keamanan |
| :--- | :--- |
| `app-settings.json` | Konfigurasi `general`, `appearance`, `editor`, `codeEditor`, `cliTools`, `hotkeys`, dan `ai` (posisi chat, preferensi ACP). |
| `recent-workspaces.json` | Daftar workspace terbaru (path & timestamp) yang juga menjadi sumber allowlist awal. |
| `window-state.json` | Geometri dan status maximize jendela utama. |
| `acp/installed.json` | Metadata agen ACP terpasang (`mode: 0o600`), katalog model per agen, dan `customEnvEncrypted` terenkripsi `safeStorage`. |
| `acp/registry-cache.json` | Cache daftar agen ACP Registry (TTL 10 menit). |
| `acp/agents/<id>/<ver>/` | Binary/artefak agen ACP yang telah diverifikasi SHA-256. |

### B. Session State Workspace (`.silicon/session.json`)
Disanitasi oleh `src/main/utils/sessionSanitizer.js` (`version: 1`, batas maks. 40 tab), disimpan dengan debounce `320ms` (`workspace:save-session`), serta *flush* sinkron saat jendela ditutup (`workspace:save-session-sync`). Menyimpan tab terbuka, pane aktif, lebar & status dock, folder expanded, mode tampilan per catatan, filter/grup/kamera graf, dan state Practice Hub.

---

## 6. Tema, Tipografi, Settings Window, & Hotkey Registry

- **Theming (`src/renderer/src/app.css`):** Token semantik **Atom One Light** (`:root`) dan **Atom One Dark** (`html.dark`) (`--bg-*`, `--border-*`, `--text-*`, `--accent-*`, `--on-accent`, `--pele-*`, `.hljs-*`).
- **Tipografi:** Default `--font-sans` (`Segoe UI`, fallback lokal `'Roboto'`) dan `--font-mono` (`Consolas`, fallback lokal `'Roboto Mono'`) dalam format variable `.woff2`, ditambah pemilih font sistem via `font-list`.
- **Settings Window (`SettingsWindow.svelte`):** Pencarian real-time lintas 8 tab (`Umum`, `Tampilan`, `Editor`, `Editor Kode`, `Bahasa & CLI`, `Pintasan`, `AI` → `Agen Eksternal` & `Skills`) dengan antrean simpan serial ter-debounce.
- **Hotkey Registry (`src/renderer/src/lib/hotkeys.js`):** 14 aksi (`open-settings`, `new-note`, `save-note`, `new-folder`, `toggle-file-tree`, `open-graph-view`, `open-library`, `open-practice`, `toggle-ai-chat`, `toggle-threads`, `new-ai-thread`, `graph-zoom-in`, `graph-zoom-out`, `graph-reset-view`) berbasis physical key code (`e.code`) dengan supresi otomatis saat kursor berada di input teks (`isTypingTarget`).

---

## 7. Build, Code-Splitting, & Packaging

- **Build (`electron.vite.config.mjs`):** Menghasilkan output di `dist/main`, `dist/preload`, dan `dist/renderer`. Manual chunks memisahkan `vendor-katex`, `vendor-hljs`, `vendor-markdown`, dan `vendor-xyflow`; komponen berat (`MonacoEditor`, `FieldRoadmapView`, `PracticeHubView`, `NoteWysiwygEditor`, `AcpRegistryView`, `pele/lazy`, `prettier`) di-lazy-load on-demand agar startup chunk tetap `< 1.5 MB`.
- **Packaging & Electron Fuses (`forge.config.mjs`):** Electron Forge v8 dengan ASAR (`unpack: '**/node_modules/font-list/**'`), Makers (`Squirrel` Windows, `ZIP`, `deb`, `rpm`), Squirrel startup handler (`src/main/utils/squirrelStartup.js`), dan `@electron/fuses`:
  - `RunAsNode: false`
  - `EnableCookieEncryption: true`
  - `EnableNodeOptionsEnvironmentVariable: false`
  - `EnableNodeCliInspectArguments: false`
  - `EnableEmbeddedAsarIntegrityValidation: true`
  - `OnlyLoadAppFromAsar: true`

---

> [← Indeks Dokumentasi](./README.md) · [Berikutnya: 02 — Workspace & Graf Pemahaman →](./02-workspace-and-knowledge-graph.md)

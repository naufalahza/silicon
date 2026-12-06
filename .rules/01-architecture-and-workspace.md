# Rule 01: Architecture, Workspace Structure, & Electron Security

> Mengacu pada [`notebook-app/app-spec.md`](../notebook-app/app-spec.md), [`notebook-app/syntax.md`](../notebook-app/syntax.md), dan [`notebook-app/ui.md`](../notebook-app/ui.md). *(Catatan: [`notebook-app/functional-requirements.md`](../notebook-app/functional-requirements.md) berstatus `deprecated` dan hanya berfungsi sebagai arsip historis.)*

## 1. Tech Stack Aktual & Pemisahan Layer Electron

### Library Aktif di Proyek (`package.json`)
- **Desktop Runtime & Build:** Electron (`^33.2.0`), `electron-vite`, Vite (`^5.4`)
- **Frontend UI:** **Svelte 5 (Runes-only)** + **Tailwind CSS v3** (`darkMode: 'class'`)
- **Editor & Visualisasi:**
  - **`d3-force`** — Graph View catatan & klaster Field (`WorkspaceGraphView.svelte`)
  - **`@xyflow/svelte` (Svelte Flow)** — Roadmap DAG interaktif per Field (`FieldRoadmapView.svelte`)
  - **`monaco-editor`** — Editor kode pada Latihan Coding (`MonacoEditor.svelte`)
- **Markdown, Math, Diagram, & Code Tooling:**
  - **`markdown-it`**, **KaTeX**, **`pele`** (`pele/lazy` untuk diagram Mermaid SVG), **`highlight.js/lib/core`** (tree-shaken), **`prettier`**, **`sql-formatter`**
- **Ikon & Font:** **`lucide-svelte`**, **`font-list`** (ditambah font lokal variable `.woff2` `Roboto` dan `Roboto Mono`)
- **Direncanakan di `app-spec.md` (Belum Terpasang di `package.json`):** `plotly.js` (Radar Chart / plot grafik & persamaan) — jangan mengimpor library ini sebelum benar-benar dipasang.

### Pemisahan Layer & Multi-Window Architecture
1. **Main Process (`src/main/`):**
   - Mengelola **2 jendela frameless (`BrowserWindow`)**: `mainWindow` (workspace utama) dan `settingsWindow` (`?window=settings`, sinkron lewat broadcast IPC `settings:applied`, `settings:context-changed`, `settings:skills-updated`, `acp:agents-updated`).
   - Lifecycle `settingsWindow` dan `activeWorkspaceContext` wajib dikelola melalui **state machine eksplisit** (`IDLE | CREATING | LOADING | READY | DESTROYED`) dengan lock pembuatan (`settingsCreatePromise`), antrean `pendingContextPayload`, dan `workspaceEpoch` monotonik—bukan sekumpulan flag boolean (`isSettingsWindowReady`, `shouldShowSettingsWhenReady`).
   - Mengelola operasi filesystem lokal Workspace, pengindeksan Graph View, Roadmap DAG (`.silicon/roadmaps.json`), katalog & runner Latihan (`.silicon/practice/`), deteksi font sistem (`font-list`), provider AI Cloud & Lokal, serta integrasi **ACP (Agent Client Protocol)** + **Localhost MCP HTTP Bridge** (`acpService.js`, `acpMcpBridge.js`).
   - **Larangan God-File & Dekomposisi:** Hindari menumpuk seluruh handler IPC dan logika domain di `src/main/index.js` atau satu service ribuan baris. Pisahkan layanan per domain dan gunakan modul bersama untuk path guard, atomic JSON store, dan registrasi IPC.
2. **Preload Script (`src/preload/index.js`):**
   - Wajib menggunakan `contextBridge.exposeInMainWorld('api', api)` dengan **`contextIsolation: true`**, **`nodeIntegration: false`**, dan **`sandbox: true`** pada semua `BrowserWindow`. Jangan sediakan fallback `window.api = api` saat `!process.contextIsolated`.
   - Ekspos hanya channel IPC tervalidasi dalam 7 namespace terstruktur: `window`, `system`, `settings`, `workspace`, `practice`, `ai`, `acp`.
   - Hindari `ipcRenderer.sendSync` dan operasi FS sinkron (`*Sync`, termasuk `cpSync`/`writeFileSync`/`existsSync`) di jalur startup, resize/move, maupun autosave.
3. **Renderer Process (`src/renderer/src/` — Svelte 5 Runes):**
   - 100% menggunakan **Svelte 5 runes** (`$state`, `$state.raw`, `$derived`, `$effect`, `$props`, `{#snippet}`/`{@render}`)—dilarang mencampur sintaks legacy Svelte 4 (`export let`, `$:`, `on:`, `createEventDispatcher`).
   - Tidak boleh mengakses API Node.js secara langsung.
   - **Isolasi Metadata Internal Sistem:** UI yang dilihat pengguna akhir wajib buta terhadap kode `FR-XX-XX`, nama file wireframe, path `.silicon/`, dan identifier internal agen/protokol.

---

## 2. Keamanan Electron & Batas Filesystem (Wajib)

1. **BrowserWindow, Navigasi, URL Eksternal, & `shell.openPath`:**
   - Aktifkan **`sandbox: true`**, **`contextIsolation: true`**, dan **`nodeIntegration: false`** pada `mainWindow` dan `settingsWindow`.
   - Pasang guard **`will-navigate`** dan **`will-redirect`** pada semua `webContents` agar konten eksternal/file lokal tidak pernah menggantikan renderer ber-IPC.
   - **Validasi Protokol Mutlak sebelum `shell.openExternal()`:** Gunakan satu helper `openSafeExternalUrl(rawUrl)` dengan `new URL(rawUrl)` yang **HANYA** mengizinkan `protocol === 'http:' || protocol === 'https:'` di `setWindowOpenHandler`, `workspace:open-external-url`, dan `acp:open-auth-url`.
   - **Anti-RCE pada `saveNoteFile` & `shell.openPath()`:** Batasi `saveNoteFile` / `readNoteFile` / `deleteNoteFile` hanya untuk berkas `.md`/`.markdown`. Pada `workspace:open-in-default-app`, verifikasi `stat.isFile()` dan **blokir ekstensi executable/script OS** (`.exe`, `.bat`, `.cmd`, `.ps1`, `.vbs`, `.vbe`, `.js`, `.jse`, `.wsf`, `.wsh`, `.hta`, `.lnk`, `.msi`, `.msp`, `.scr`, `.com`, `.pif`, `.reg`, `.sh`, `.app`, `.command`).
   - **CSP ketat (`src/renderer/index.html`):** Hilangkan `'unsafe-inline'` pada `script-src` di build produksi; sertakan `object-src 'none'; base-uri 'self'; form-action 'none'; frame-src 'none'`.
2. **Otorisasi `workspacePath` di Main Process & Satu Path Guard Terpusat:**
   - **Jangan pernah mempercayai `workspacePath` arbitrer dari renderer IPC:** Main Process wajib memvalidasi bahwa `workspacePath` yang diminta cocok dengan `activeWorkspaceContext.path` (atau terdaftar di allowlist `recent-workspaces.json` yang sudah terverifikasi lewat dialog native `dialog.showOpenDialog`). Saat `workspace:open-path` dipanggil, pastikan direktori target **benar-benar ada** (`stat.isDirectory()`)—jangan diam-diam membuat folder baru di disk!
   - Seluruh operasi file/catatan/field/skill/latihan/AI/ACP **WAJIB** menggunakan satu modul guard bersama (`src/main/utils/pathGuard.js`) dan **tidak boleh** menduplikasi pengecekan path atau `sanitizeFileName` secara terpisah (termasuk untuk `.silicon/ai/skills/<slug>/SKILL.md` via `resolveSafeSubpath`).
   - Guard wajib:
     1. Menyelesaikan path kanonis dengan `fs.realpath()` (untuk path yang ada atau direktori induk terdekat yang ada) guna mencegah escape via symlink / NTFS junction.
     2. **Anti Dangling-Symlink Write-Escape:** Saat `fs.realpath(current)` melempar `ENOENT`/`ENOTDIR`, wajib periksa `fs.lstat(current)` — jika `lstat` berhasil dan `isSymbolicLink()` bernilai `true`, **tolak seketika** agar write tidak mengikuti symlink menggantung ke luar workspace.
     3. Menghitung `const rel = path.relative(realRoot, realTarget)` dan menolak bila **`path.isAbsolute(rel)`** (kritis di Windows agar lintas drive `D:\` -> `C:\` tidak lolos!), `rel === '..'`, atau `rel.startsWith('..' + path.sep)`.
     4. **Anti NTFS Alternate Data Streams (ADS):** Tolak karakter `:` pada setiap segmen `rel` (seperti `file.md:stream` atau `.silicon:ads`) serta input drive-relative `^[a-zA-Z]:`.
     5. Memblokir direktori `.silicon/` secara **case-insensitive berdasarkan segmen path** (`rel.split(/[\\/]/)[0].toLowerCase() === '.silicon'`) setelah resolusi—sehingga `./.silicon/`, `.SILICON`, atau `.silicon.` di Windows NTFS tidak pernah lolos.
     6. Menolak operasi jika `workspacePath` kosong (`null`/undefined) — **dilarang** fallback ke `path.resolve(filePath)`.
     7. Memvalidasi nama folder/file terhadap karakter terlarang, `.` / `..`, titik/spasi di akhir nama (NTFS), dan nama perangkat Windows (`CON`, `PRN`, `AUX`, `NUL`, `COM1-9`, `LPT1-9`).
   - Gunakan `fs.lstat()` (bukan `fs.stat()`) pada path **sebelum** dereference saat traversal, penghapusan, atau pemindahan agar operasi delete/rename/move tidak pernah menghapus atau memindah target symlink di luar maupun di dalam workspace secara tidak sengaja.
3. **Kredensial, Atomic Persistence, & Cache Consistency:**
   - Simpan API key cloud (`ai-credentials.json`) dan secret `customEnv` agen ACP menggunakan **`safeStorage.encryptString()`** di `app.getPath('userData')` dengan izin file terbatas (`0o600`). **Dilarang keras** melakukan downgrade diam-diam ke base64 plaintext saat `safeStorage.isEncryptionAvailable()` bernilai `false`.
   - Fungsi status UI seperti `getProviderCredentialStatuses()` **tidak boleh** mendekripsi dan menimbun plaintext API key ke heap cache; dekripsi key hanya on-demand saat dibutuhkan oleh `getProviderApiKey(providerId)`.
   - Semua penulisan JSON penting (`app-settings.json`, `ai-credentials.json`, `.silicon/settings.json`, `.silicon/roadmaps.json`, `.silicon/session.json`, `.silicon/ai/threads/index.json`, `acp/installed.json`, `recent-workspaces.json`, `window-state.json`) wajib menggunakan **atomic write** (tulis ke file sementara di direktori sama lalu `rename` dengan retry `EPERM`/`EBUSY` di Windows) di dalam **per-file async mutex**.
   - **Anti Cache Poisoning:** Perbarui cache di memori **hanya setelah** atomic write berhasil di dalam mutex, kembalikan klona aman (bukan referensi objek cache mutable), dan hindari `Map` cache global tanpa batas eviksi.

---

## 3. Struktur Penyimpanan Aplikasi & Workspace

### A. Penyimpanan Global Aplikasi (`app.getPath('userData')`)
- `app-settings.json` — Konfigurasi `general`, `appearance`, `editor` (Monaco), `ai` (5 provider + ACP), dan `hotkeys`.
- `ai-credentials.json` — Kredensial provider Cloud terenkripsi `safeStorage`.
- `recent-workspaces.json` & `window-state.json` — Riwayat Workspace dan geometri jendela (gunakan `win.getNormalBounds()` agar dimensi maximize tidak merusak normal bounds).
- `acp/` — `installed.json`, `registry-cache.json`, dan direktori instalasi agen eksternal `agents/<agentId>/<version>/`.

### B. Struktur Direktori Workspace (`notebook-app/syntax.md` + Realitas Implementasi)
```text
Nama_Workspace/
├── .silicon/                     # TERSEMBUNYI dari File Tree & pencarian user
│   ├── practice/
│   │   ├── questions/            # Latihan Soal (<slug>.json, 1 file = 1 soal + sub_questions rekursif)
│   │   └── coding/               # Latihan Coding (<slug>/problem.json + <slug>/solutions/)
│   ├── settings.json             # Metadata workspace, mirror appearance, aiDefaults, fields[]
│   ├── session.json              # State tab terbuka, panel dock, kamera graf, filter latihan
│   ├── roadmaps.json             # Peta DAG kurikulum per Field (schema v4)
│   └── ai/
│       ├── threads/              # index.json + <threadId>.json
│       ├── agents/               # TEACHING_AGENT.md, RESEARCH_AGENT.md, CODING_AGENT.md, EVALUATION_AGENT.md
│       └── skills/<slug>/SKILL.md# Built-in (pseudocode, interactive-design, create-field, create-soal) + custom
├── Note A.md                     # Catatan Markdown (.md) bebas di root atau sub-folder mana saja
├── image1.png                    # Berkas aset/sumber (gambar, PDF, data JSON, model 3D, dll.) bebas di workspace
├── data.json
├── model.obj
└── a folder/                     # Organisasi folder sepenuhnya bebas oleh pengguna
    ├── Note C.md
    └── image2.png
```

- Direktori `.silicon/` (case-insensitive) **tidak boleh** muncul di *File Tree* maupun hasil pencarian pengguna.
- **Jalur Baca Murni Read-Only (Anti Write-on-Read):** Handler/fungsi baca (`workspace:load-data`, `listPracticeItems`, `loadAllWorkspaceRoadmaps`, `readWorkspaceSession`) **dilarang** melakukan scaffolding direktori, migrasi berkas, penghapusan `.md` legacy, penulisan `.silicon/*.json`, atau penghapusan cache pada jalur baca. Jalankan scaffolding & migrasi hanya secara eksplisit sekali saat `workspace:create` atau `workspace:open-*` (dilindungi per-workspace promise lock).
- Operasi `practice:*` (yang seluruh filenya berada di dalam `.silicon/practice/`) tidak perlu memicu re-scan `readWorkspaceFileTree` / `buildWorkspaceGraphData` penuh.
- Hindari re-scan penuh seluruh disk pada setiap autosave `onChange`—gunakan pembaruan indeks inkremental untuk file yang berubah dan sediakan file watcher terkelola (dibersihkan saat pindah workspace / `before-quit`) bila sinkronisasi eksternal diaktifkan.

---

## 4. Keamanan Eksekusi Kode Latihan, Script Terminal, & Streamlit

- **Eksekusi Kode Latihan (`practiceService.js`) & Script Terminal (`execute_terminal_script`):**
  - Wajib `shell: false` (jangan pernah lewat `cmd.exe /c` atau `sh -c` dengan input mentah).
  - Saring `process.env` ke allowlist minimal (`PATH`, `SYSTEMROOT`, `COMSPEC`, `TEMP`, `TMP`, `PATHEXT`, `HOME`, `LANG`, `PYTHONUTF8=1`) agar token/secret host tidak bocor ke kode pelajar/AI.
  - Terapkan timeout ketat, batas ukuran stdout/stderr, dan **matikan seluruh process tree** saat timeout/batal (`taskkill /pid <pid> /T /F` di Windows; `detached: true` + `process.kill(-pid, 'SIGKILL')` di Linux/macOS).
  - Sensor (`redact`) `input`, `expectedOutput`, `actualOutput`, dan `stderr` untuk test case dengan `isHidden: true` sebelum dikirim ke Renderer via IPC, dan jangan pernah fallback mengeksekusi hidden test case ketika `includeHidden === false`.
- **Pembuatan Aplikasi Streamlit (`create_streamlit_app` — saat diimplementasikan):**
  - Simpan script hanya di subdirektori terkendali dalam Workspace dan kelola child process agar pasti berhenti saat tab/aplikasi ditutup.

# AGENTS.md — Silicon (Aplikasi Pembelajaran Software Engineering Terintegrasi AI)

> [!IMPORTANT]
> **Sumber Kebenaran Proyek:**
> - Identitas aplikasi: **Silicon** — ikon resmi di [`resources/silicon.svg`](./resources/silicon.svg) (sumber asli: [`notebook-app/silicon.svg`](./notebook-app/silicon.svg); aset window icon di `resources/icon.ico` & `resources/icon.png`; komponen UI di [`SiliconIcon.svelte`](./src/renderer/src/lib/components/SiliconIcon.svelte)).
> - Spesifikasi fungsional & domain: [`notebook-app/app-spec.md`](./notebook-app/app-spec.md), [`notebook-app/syntax.md`](./notebook-app/syntax.md), dan [`notebook-app/ui.md`](./notebook-app/ui.md).
> - **Catatan Status Dokumen:** [`notebook-app/functional-requirements.md`](./notebook-app/functional-requirements.md) berstatus **`deprecated`** (arsip historis saja). Gambar di `notebook-app/_assets/wireframe/` sudah **tua** — gunakan **source code terbaru** di `src/` beserta aturan di [`.rules/`](./.rules/) sebagai acuan desain UI terkini.
> - **Skill Code Review Proyek:** Untuk setiap audit kode, PR review, atau refactoring besar, ikuti panduan iteratif di [`.agents/skills/code-review/SKILL.md`](./.agents/skills/code-review/SKILL.md).

> [!CAUTION]
> **1. LARANGAN MUTLAK MENAMPILKAN DATA INTERNAL SISTEM & KODE REQUIREMENT (`FR-XX-XX`) DI UI PENGGUNA!**
> Aplikasi yang di-deliver ke pengguna **WAJIB BUTA (blind) terhadap metadata spesifikasi & detail internal developer**:
> - **DILARANG KERAS** merender kode `FR-XX-XX`, nama file wireframe (`*.png`), path tersembunyi (`.silicon/`, `settings.json`), nama file definisi agen (`TEACHING_AGENT.md`, `RESEARCH_AGENT.md`), sintaks mentah (`~~~question`), atau identifier internal mentah (`oauth-personal`, `selectedNode.id`, `step.toolName` mentah, `agent.id` mentah, `stopReason` mentah) di teks UI, badge, tombol, tooltip, placeholder, toast, maupun pesan error.
>
> **2. LARANGAN PLACEHOLDER WIREFRAME / SKELETON MENTAH!**
> - **DILARANG KERAS** membiarkan kotak kosong bergaris putus-putus (`border-dashed`), border hitam tebal `2px solid black`, teks placeholder mentah, atau gambar statis `roadmap.sh` di UI produksi.
> - **WAJIB** membangun UI aplikasi desktop modern berstandar **Obsidian**, **Zed**, dan **JetBrains IDE** menggunakan token semantik **Atom One Dark & Light** (`--bg-*`, `--text-*`, `--accent-*`, `--on-accent`), border halus `1px`, dan ikon **Lucide**.
>
> **3. KEBIJAKAN TRANSPARANSI AI & ZERO-FALLBACK!**
> - **DILARANG KERAS** berpindah diam-diam ke bank soal lokal, respons AI tiruan, template roadmap statis mini (4–9 node) saat `plan.modules` kosong, URL pencarian sintetis, atau model default lain saat AI gagal (koneksi, API key kosong, 429, server lokal offline, atau output invalid). Seluruh kegagalan (termasuk kegagalan lazy-load UI) wajib dilaporkan secara jujur dan ramah pengguna dengan aksi pemulihan (Coba Lagi / Buka Setelan AI).

---

## 1. Gambaran Umum & Sistem Pembelajaran (`notebook-app/app-spec.md`)

**Silicon** adalah aplikasi desktop berbasis **Electron + Electron Vite + Svelte 5 (Runes) + Tailwind CSS** untuk melatih pemahaman berbagai bidang *Software Engineering*:

1. **Workspace, Graph View (`d3-force`), & Field:**
   - Pelajar memulai dari **Workspace** kosong untuk mengelola ruang belajar lokal.
   - **Field** (mirip mata kuliah perguruan tinggi) dikaitkan otomatis oleh AI dengan *Software Engineering*. Setiap Field memiliki **Roadmap DAG interaktif** berbasis **Svelte Flow (`@xyflow/svelte`)** dengan target **minimum 50 node topik ilmu**.
   - Saat pembuatan Field, AI melakukan **Probing awal 6–10 soal dasar** untuk memetakan pemahaman awal dan lubang pengetahuan (*knowledge gaps*).
2. **Note Taking & Discovery-Based Learning:**
   - AI menyusun silabus/roadmap kurikulum perguruan tinggi dan **tidak menyuapi materi penuh**, melainkan memandu pelajar membaca/menonton referensi eksternal (atau file referensi di dalam workspace) lalu meringkasnya pada **Node** catatan Markdown (`.md`) di editor **WYSIWYG / Source / Read**.
   - *(Dalam roadmap pengembangan: Active Recall / Blurting & Radar Chart performa pelajar dengan `plotly.js`.)*
3. **Practice (Latihan Soal & Latihan Coding):**
   - **Latihan Soal (`.silicon/practice/questions/*.json`):** Disimpan sebagai berkas JSON terstruktur (`schemaVersion: 1`, field teks tetap mendukung Markdown + LaTeX), mendukung gaya `to_the_point` atau `long_form`, **`sub_questions` multi-lapis rekursif**, dengan **4 tipe jawaban**:
     1. **Pilihan Ganda (`multiple_choice`)**: **5 opsi (`A`–`E`)**
     2. **Isian Bilangan (`numeric`)**: angka/desimal/ilmiah/pecahan yang diverifikasi komputasi matematika aman
     3. **Isian Singkat (`short_text`)**
     4. **Teks Markdown (`markdown_text`)**
   - **Latihan Coding (`.silicon/practice/coding/<slug>/`):** Berkas spesifikasi **`problem.json`** + kode solusi pelajar di subdirektori **`solutions/`**; mendukung mode **`implementation` (LeetCode-Style)** dan **`debugging` (2-tahap: identifikasi bug -> perbaiki kode)**, mode bahasa **`restricted`** maupun **`free`**, editor **Monaco**, dan test runner lokal multi-bahasa.
   - **Skala Kesulitan `1–10`:** AI **dibatasi ketat pada tingkat `1–5`** (`MAX_AI_PRACTICE_DIFFICULTY = 5`); tingkat **`6–10`** (hingga setara olimpiade internasional) **hanya** berasal dari impor soal buatan manusia atau OCR.
4. **Project-Based Learning *(direncanakan di `projects/`)*:**
   - AI merekomendasikan dan membimbing proyek perangkat lunak sesuai spesifikasi tanpa menuliskan keseluruhan proyek.

---

## 2. Tech Stack Aktual & Arsitektur Aplikasi

### Library Terpasang & Aktif (`package.json`)
- **Runtime & Bundler:** Electron (`^33.2.0`), `electron-vite`, Vite (`^5.4`)
- **UI Framework & Styling:** **Svelte 5 (Runes-only)**, Tailwind CSS v3 (`darkMode: 'class'`), tema **Atom One Dark / Light**
- **Tipografi:** Default sistem (**`Segoe UI`** & **`Consolas`**) + fallback font lokal variable `.woff2` (**`Roboto`** & **`Roboto Mono`**) serta deteksi font sistem via **`font-list`**
- **Visualisasi & Editor:** **`d3-force`** (Graph View), **`@xyflow/svelte`** (Svelte Flow Roadmap DAG), **`monaco-editor`** (Coding Practice)
- **Markdown, Math, Diagram, & Code Tooling:** **`markdown-it`**, **KaTeX**, **`pele`** (`pele/lazy` untuk diagram Mermaid SVG), **`highlight.js/lib/core`**, **`prettier`**, **`sql-formatter`**, **`lucide-svelte`**
- **Direncanakan di `app-spec.md` (Belum Terpasang):** `plotly.js` *(jangan diimpor sebelum dipasang)*.

### Arsitektur Multi-Window & Proses Electron
- **Main Process (`src/main/`):**
  - Mengelola 2 `BrowserWindow` frameless (`mainWindow` + `settingsWindow` di `?window=settings`) dengan ikon aplikasi Silicon (`resources/icon.ico` / `resources/icon.png`).
  - Layanan inti: `index.js` (lifecycle & IPC), `fileService.js`, `fieldService.js`, `noteService.js`, `settingsService.js`, `roadmapService.js`, `practiceService.js`, `practiceParser.js` (migrasi legacy + domain), `aiChatService.js`, `acpService.js`, `acpMcpBridge.js`, `ai/*`, dan `utils/*`.
  - **Dual-Mode AI:** Direct LLM Providers (**Google**, **Anthropic**, **OpenAI**, **Ollama**, **llama.cpp**) + **External ACP Agents (Agent Client Protocol)** melalui JSON-RPC 2.0 stdio dan **Localhost Streamable HTTP MCP Bridge** (`127.0.0.1:0`, server `silicon_app`).
- **Preload (`src/preload/index.js`):** Ekspos `window.api` via `contextBridge` (`window`, `system`, `settings`, `workspace`, `practice`, `ai`, `acp`) dengan `contextIsolation: true`, `nodeIntegration: false`, dan `sandbox: true`.
- **Renderer (`src/renderer/src/`):** 100% Svelte 5 runes; mendukung unified tab bar (`graph`, `note`, `roadmap`, `skill`, `practice`, `practice-item`, `acp-registry`).

---

## 3. Struktur Direktori Workspace

```text
Nama_Workspace/
├── .silicon/                     # TERSEMBUNYI dari File Tree & pencarian user
│   ├── practice/
│   │   ├── questions/            # Latihan Soal (<slug>.json)
│   │   └── coding/               # Latihan Coding (<slug>/problem.json + <slug>/solutions/)
│   ├── settings.json             # Metadata workspace, mirror appearance, aiDefaults, fields[]
│   ├── session.json              # State sesi UI (tab terbuka, dock, kamera graf, filter)
│   ├── roadmaps.json             # Peta DAG kurikulum per Field (schema v4)
│   └── ai/
│       ├── threads/              # index.json + <threadId>.json
│       ├── agents/               # TEACHING_AGENT.md, RESEARCH_AGENT.md, CODING_AGENT.md, EVALUATION_AGENT.md
│       └── skills/<slug>/SKILL.md# Built-in (pseudocode, interactive-design, create-field, create-soal) + custom
├── Note A.md                     # Catatan Markdown (.md) bebas di root atau sub-folder mana saja
├── image1.png                    # Aset gambar, data, model 3D, PDF, dll. bebas di workspace
├── data.json
├── model.obj
└── a folder/                     # Organisasi folder sepenuhnya bebas dikelola pengguna
    ├── Note C.md
    └── image2.png
```

---

## 4. Invarian Rekayasa, Keamanan, & Kualitas Kode (Hasil Audit Iteratif)

Setiap perubahan kode di repo ini **wajib** mematuhi batas keamanan dan kualitas berikut (detail lengkap ada di `.rules/05-security-performance-and-code-quality.md`):

1. **Otorisasi Workspace & Path Guard Tunggal di Windows:**
   - Main Process adalah satu-satunya otoritas `workspacePath` (validasi terhadap `activeWorkspaceContext.path` / allowlist workspace terverifikasi; jangan percaya `workspacePath` arbitrer dari renderer IPC).
   - Gunakan satu path guard terpusat (`src/main/utils/pathGuard.js`) yang memeriksa `fs.realpath()`, `fs.lstat()` (**termasuk saat `ENOENT` untuk mencegah dangling-symlink write-escape**), **`path.isAbsolute(rel)`** (anti cross-drive `D:\` -> `C:\`), menolak **NTFS Alternate Data Streams (`:`)**, dan memblokir segmen `.silicon` (case-insensitive + trailing dot NTFS).
2. **Validasi URL Ketat, Anti-SSRF, & Anti-RCE:**
   - Validasi `new URL()` hanya `http:`/`https:` pada `setWindowOpenHandler`, `will-navigate`, `will-redirect`, `openExternal`, `md.validateLink`, dan `AcpAgentIcon` (`https:` saja).
   - Batasi `saveNoteFile` hanya ke berkas `.md`/`.markdown` dan terapkan denylist ekstensi executable OS pada `shell.openPath()`.
   - **Dilarang keras** menggunakan `node:vm`, `eval()`, atau `new Function()` pada output AI (gunakan AST evaluator di `mathEvaluator.js`).
   - Eksekutor kode latihan wajib menyaring `process.env` ke allowlist minimal, mematikan seluruh *process tree* (`taskkill /T /F` di Windows, `-pid` di POSIX), dan menyensor hidden test case (`isHidden: true`) dari IPC.
   - **ACP & MCP:** MCP HTTP bridge wajib Bearer token + cek `Host`/`Origin`; ACP installer wajib `https:`, `redirect: 'manual'` dengan validasi tiap hop, blokir IP privat & IPv4-mapped IPv6 (`::ffff:`), verifikasi SHA-256, bebas Zip-Slip, containment binary, tanpa `cmd.exe /c` dengan argumen mentah, `safeStorage` + `sanitizeRegistryEnv` untuk `customEnv`, serta `fs/write_text_file` & auto-approve permission yang **fail-closed**.
3. **Anti-XSS & Strict CSP:** Jangan pernah menyisipkan teks mentah ke `innerHTML` di editor WYSIWYG; aktifkan `sandbox: true` dan hilangkan `'unsafe-inline'` dari `script-src` di produksi; hindari substitusi placeholder statis (`@@...@@`) yang dapat menembus atribut HTML (`href`, `alt`) atau blok kode.
4. **Anti-Hidden State Machines & Side-Effect Hygiene:**
   - Modelkan state multi-mode/eksklusif dengan **state machine eksplisit / discriminated union**, bukan kumpulan boolean atau sentinel temporal rapuh (`nextEditorModeOverride`, `isSettingsWindowReady`/`shouldShowSettingsWhenReady`, `selectedNodeId/GroupId/EdgeId`).
   - Bungkus setiap flag suppress/guard sementara (`suppressChangeEvent`, `isApplyingSessionState`, `isCancelingTurn`) dengan **`try ... finally`** agar tidak pernah stuck; bersihkan drag/pan/resize pada **`window.blur`** selain `window.mouseup`.
   - **Jalur baca murni read-only:** Fungsi `get*`/`list*`/`load*`/`parse*` dilarang diam-diam menulis disk, memigrasi file, menghapus cache, atau memutasi argumen in-place. Perbarui cache hanya *setelah* atomic write sukses, dan selalu evict promise cache saat `.catch` (`loadPele`, `loadPrettier*`, `loadMonacoRuntime`).
   - Daftarkan listener IPC di `onMount` secara **sinkron sebelum `await` pertama**; snapshot `(targetPath, targetLang, reqSeq)` sebelum setiap `await` dan cek ulang di `try`/`catch`/`finally`; gunakan `untrack()` untuk pembacaan non-trigger di `$effect`.
5. **Integritas Data, Konkurensi AI/ACP, & Katalog Model:**
   - Gunakan atomic write (temp + `rename`) + per-file mutex + invalidasi cache konsisten untuk seluruh file JSON state.
   - Gunakan parser YAML aman (single-pass unescape, hormati single-quote YAML, blokir `__proto__`/`constructor`) agar perintah LaTeX (`\theta`, `\nabla`, `\rho`) tidak pernah rusak.
   - Gunakan ID model default yang dikonfigurasi proyek (`gemini-4-hydrogen`, `claude-sonnet-5-5`, `gpt-6.2-sol`) serta model produksi valid di `modelCatalog.js`; larang ID fiktif/usang di luar `LEGACY_CLOUD_MODEL_ALIASES` dan larang silent model rewrite.
   - Gunakan `Map<sessionId, TurnContext>` + `initPromise` pada `AcpClientProcess`, pastikan tombol Cancel menghentikan baik direct LLM maupun ACP, dan jaga pasangan `assistant(toolCalls)` <-> `role: 'tool'` di `llmHistory` tetap utuh.
6. **Performa, Modularitas (Anti God-File), & Kebersihan Komentar/Kode:**
   - Lazy-load modul berat (`monaco-editor`, `prettier`) agar startup chunk `dist/renderer/assets/App-*.js` tetap **< 1.5 MB**.
   - Gunakan `$state.raw` untuk `d3-force`/`@xyflow/svelte`, throttle streaming Markdown dengan `requestAnimationFrame` + sticky bottom scroll, dan hindari deep clone `JSON.parse(JSON.stringify(...))` per keystroke.
   - **Batas ukuran file:** Peringatan lunak > **600 baris**, wajib pecah > **1.000 baris**. Jangan menambah fitur besar baru ke dalam mega-file eksisting tanpa mengekstrak modul/komponen terisolasi.
   - **Komentar & Anti Dead Code:** Komentar hanya menjelaskan *mengapa* (invarian/trade-off), bukan mengulang *apa* yang dilakukan kode. Hapus komentar kontradiktif/basi (`FR-XX-XX`, `NUMERIC VM`, `~~~question`, `notes/<Field>/`), kode mati, komponen/ekspor tak terpakai, dan `$state` write-only.

---

## 5. Daftar Aturan Modular (`.rules/`) & Skill Review

- [`.rules/01-architecture-and-workspace.md`](./.rules/01-architecture-and-workspace.md) — Tech stack aktual, multi-window Electron, otorisasi workspace IPC, struktur `userData` & Workspace, path guard terpusat, atomic writes, jalur baca murni read-only, dan keamanan eksekusi kode.
- [`.rules/02-ui-ux-and-design-system.md`](./.rules/02-ui-ux-and-design-system.md) — Zero Internal-Data Exposure, anti-placeholder wireframe, token semantik Atom One Dark/Light (`--on-accent`), tipografi `Segoe UI` / `Consolas` (fallback `Roboto` / `Roboto Mono`), aksesibilitas, dan standar layar utama.
- [`.rules/03-markdown-and-content-rendering.md`](./.rules/03-markdown-and-content-rendering.md) — Pipeline terpusat `markdown-it` + KaTeX + `pele` Mermaid + `highlight.js`, anti-XSS WYSIWYG, YAML round-trip aman LaTeX, serta skema JSON Latihan Soal (`.silicon/practice/questions/*.json`) & Latihan Coding (`coding/<slug>/problem.json`).
- [`.rules/04-ai-agents-skills-and-tools.md`](./.rules/04-ai-agents-skills-and-tools.md) — Arsitektur Dual-Mode (Direct LLM + ACP/MCP), 4 AI Agents, built-in & custom `SKILL.md`, status AI Tools, katalog model, Zero-Fallback, integritas `llmHistory`, dan keamanan ACP/MCP.
- [`.rules/05-security-performance-and-code-quality.md`](./.rules/05-security-performance-and-code-quality.md) — Daftar periksa keamanan non-negotiable, anti-hidden state machines, side-effect hygiene, komentar & anti dead code, anggaran performa & bundle, batas ukuran file, serta gerbang verifikasi.
- [`.agents/skills/code-review/SKILL.md`](./.agents/skills/code-review/SKILL.md) — Skill code review iteratif 5-pass khusus proyek Silicon.

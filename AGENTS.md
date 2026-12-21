# AGENTS.md — Silicon (Aplikasi Pembelajaran Software Engineering Terintegrasi AI)

> [!IMPORTANT]
> **Sumber Kebenaran Proyek:**
> - Identitas aplikasi: **Silicon** — ikon resmi di [`resources/silicon.svg`](./resources/silicon.svg) (sumber asli: [`notebook-app/silicon.svg`](./notebook-app/silicon.svg); aset window icon di `resources/icon.ico` & `resources/icon.png`; komponen UI di [`SiliconIcon.svelte`](./src/renderer/src/lib/components/SiliconIcon.svelte)).
> - Spesifikasi fungsional, domain, & status pengerjaan: [`notebook-app/app-spec.md`](./notebook-app/app-spec.md), [`notebook-app/software-requirement-specification.md`](./notebook-app/software-requirement-specification.md), [`notebook-app/kanban.md`](./notebook-app/kanban.md), [`notebook-app/syntax.md`](./notebook-app/syntax.md), dan [`notebook-app/ui.md`](./notebook-app/ui.md).
> - Dokumentasi teknis arsitektur & fitur utama: [`notebook-app/docs/README.md`](./notebook-app/docs/README.md) (diperbarui secara inkremental mengikuti fitur utama).
> - **Catatan Status Aset Visual:** Gambar di `notebook-app/_assets/wireframe/` sudah **tua** — gunakan **source code terbaru** di `src/` beserta aturan di [`.rules/`](./.rules/) sebagai acuan desain UI terkini.
> - **Skill Code Review Proyek:** Untuk setiap audit kode, PR review, atau refactoring besar, ikuti panduan iteratif di [`.agents/skills/code-review/SKILL.md`](./.agents/skills/code-review/SKILL.md).

> [!CAUTION]
> **1. LARANGAN MUTLAK MENAMPILKAN DATA INTERNAL SISTEM & KODE REQUIREMENT (`FR-XX-XX`) DI UI PENGGUNA!**
> Aplikasi yang di-deliver ke pengguna **WAJIB BUTA (blind) terhadap metadata spesifikasi & detail internal developer**:
> - **DILARANG KERAS** merender kode `FR-XX-XX`, nama file wireframe (`*.png`), path tersembunyi (`.silicon/`, `settings.json`), sintaks mentah (`~~~question`), atau identifier internal mentah (`oauth-personal`, `selectedNode.id`, `step.toolName` mentah, `agent.id` mentah, `stopReason` mentah) di teks UI, badge, tombol, tooltip, placeholder, toast, maupun pesan error.
>
> **2. LARANGAN PLACEHOLDER WIREFRAME / SKELETON MENTAH!**
> - **DILARANG KERAS** membiarkan kotak kosong bergaris putus-putus (`border-dashed`), border hitam tebal `2px solid black`, teks placeholder mentah, atau gambar statis `roadmap.sh` di UI produksi.
> - **WAJIB** membangun UI aplikasi desktop modern berstandar **Obsidian**, **Zed**, dan **JetBrains IDE** menggunakan token semantik **Atom One Dark & Light** (`--bg-*`, `--text-*`, `--accent-*`, `--on-accent`), border halus `1px`, dan ikon **Lucide**.
>
> **3. KEBIJAKAN TRANSPARANSI AI & ZERO-FALLBACK!**
> - **DILARANG KERAS** berpindah diam-diam ke bank soal lokal, respons AI tiruan, template roadmap statis mini (4–9 node) saat `plan.modules` kosong, URL pencarian sintetis, atau model default lain saat AI gagal (koneksi, API key kosong, 429, server lokal offline, atau output invalid). Seluruh kegagalan (termasuk kegagalan lazy-load UI) wajib dilaporkan secara jujur dan ramah pengguna dengan aksi pemulihan (Coba Lagi / Buka Setelan AI).

> [!IMPORTANT]
> **4. KEWAJIBAN SINKRONISASI PERUBAHAN PENTING PROYEK KE FILE TERKAIT!**
> Setiap kali AI mengimplementasikan fitur baru, mengubah arsitektur/kontrak, memperbaiki bug berulang, atau menyelesaikan tugas yang membawa perubahan penting pada proyek, **WAJIB** memperbarui file yang sesuai dalam sesi yang sama:
> - **Kebutuhan sistem (fungsional / non-fungsional):** perbarui [`notebook-app/software-requirement-specification.md`](./notebook-app/software-requirement-specification.md).
> - **Informasi penting bagi pengguna (fitur utama, alur pakai, prasyarat, perintah run/build):** perbarui [`README.md`](./README.md).
> - **Kesalahan atau pola bug yang sering terulang (keamanan, state, UI, AI/ACP, konstruksi kode):** catat aturan pencegahannya di file yang relevan pada [`.rules/`](./.rules/).
> - **Dokumentasi teknis (arsitektur, diagram, IPC, skema JSON, modul inti):** perbarui dokumen terkait di [`notebook-app/docs/`](./notebook-app/docs/README.md).
> - **Perubahan status fitur / progres pengerjaan:** perbarui papan status di [`notebook-app/kanban.md`](./notebook-app/kanban.md).
> - **Perubahan spesifikasi proyek:** perbarui [`notebook-app/app-spec.md`](./notebook-app/app-spec.md) **apabila** prompt pengguna secara eksplisit mengubah spesifikasi domain atau perilaku produk.

---

## 1. Gambaran Umum & Sistem Pembelajaran (`notebook-app/app-spec.md`)

**Silicon** adalah aplikasi desktop berbasis **Electron + Electron Vite + Svelte 5 (Runes) + Tailwind CSS** untuk melatih literasi dan pemahaman berbagai bidang *Software Engineering*:

1. **Workspace, Prasyarat Sumber Belajar, Field, & Perpustakaan:**
   - Pelajar memulai dari **Workspace** kosong untuk menyimpan catatan dan sumber lokal, serta **diharuskan mencari sumber pembelajaran** (internet, buku, atau slide PPT) terlebih dahulu sebagai patokan belajar.
   - **Field** (mirip mata kuliah perguruan tinggi) dikaitkan otomatis oleh AI dengan *Software Engineering*. Setiap Field memiliki **Roadmap DAG interaktif** berbasis **Svelte Flow (`@xyflow/svelte`)** dengan target **minimum 50 node topik ilmu**, dan disimpan di **Perpustakaan**.
   - Saat pembuatan Field, AI melakukan **Probing awal** melalui beberapa soal ilmu dasar (6–10 soal; inspirasi: MIT OCW 6.006 ps0) untuk memetakan pemahaman awal dan lubang pengetahuan (*knowledge gaps*).
2. **Graf Pemahaman / Knowledge Graph (`d3-force`):**
   - Selaras dengan `app-spec.md`, **Graf Pemahaman** (`understandingGraph.js`, `UnderstandingGraphNodeCard.svelte`, `WorkspaceGraphView.svelte`) memvisualisasikan seluruh **node topik Roadmap** beserta jalur prasyarat berarah lintas Field.
   - Radius node dan cincin progres tumbuh secara dinamis mengikuti progres belajar (catatan terkait, referensi selesai, dan latihan soal/coding selesai), dilengkapi mode pewarnaan (`Kelompok` / `Status Progres` / `Tingkat`), filter rekursif atribut Roadmap, pengelompokan klaster PCA ellipse, kontrol fisika/tampilan, dan klik-untuk-fokus langsung ke node Roadmap terkait.
3. **Discovery-Based Learning & Batasan AI:**
   - AI menyusun roadmap berdasarkan kurikulum perguruan tinggi terpercaya dan **tidak menyuapi materi penuh**, melainkan memandu pelajar mencari referensi eksternal dan mereview hasil temuan pelajar. Pelajar meringkas pemahaman pada catatan Markdown (`.md`) di editor **Visual (WYSIWYG) / Source / Raw / Read**.
   - **Batasan AI Wajib (`app-spec.md`):**
     1. **Tidak membuat catatan yang isinya materi kecuali diminta secara eksplisit.**
     2. **Tidak membuat roadmap jika tidak menyimpan materi yang relevan yang cukup.**
4. **Practice (Latihan Soal & Latihan Coding):**
   - **Latihan Soal (`.silicon/practice/questions/*.json`):** Disimpan sebagai berkas JSON terstruktur (`schemaVersion: 1`, field teks tetap mendukung Markdown + LaTeX), mendukung gaya `to_the_point` atau `long_form`, **`sub_questions` multi-lapis rekursif**, ruang proses pengerjaan (teks; spesifikasi mendukung teks atau gambar per soal/sub-soal), dengan **4 tipe jawaban**:
     1. **Pilihan Ganda (`multiple_choice`)**: beberapa opsi jawaban (**Default 5** opsi `A`–`E`; **2 opsi jika Benar/Salah**)
     2. **Isian Bilangan (`numeric`)**: angka/desimal/ilmiah/pecahan yang diverifikasi komputasi matematika AST aman
     3. **Isian Singkat (`short_text`)**
     4. **Teks Markdown (`markdown_text`)**
   - **Latihan Coding (`.silicon/practice/coding/<slug>/`):** Berkas spesifikasi **`problem.json`** + kode solusi pelajar di subdirektori **`solutions/`**; mendukung mode **`implementation` (LeetCode-Style)** dan **`debugging` (2-tahap: identifikasi bug -> perbaiki kode)**, mode bahasa **`restricted`** maupun **`free`**, editor **Monaco**, dan test runner lokal multi-bahasa.
   - **Skala Kesulitan `1–10`:** Tingkat 1 (elementer), tingkat 5 (persiapan ujian tingkat Sarjana), tingkat 10 (setara olimpiade internasional). AI **dibatasi ketat pada tingkat `1–5`** (`MAX_AI_PRACTICE_DIFFICULTY = 5`); tingkat **`6–10`** **hanya** berasal dari impor soal buatan manusia atau fitur **OCR teks soal**.
5. **Project-Based Learning & Roadmap Pengembangan (`app-spec.md`):**
   - **Project-Based Learning:** AI merekomendasikan & membimbing proyek perangkat lunak sesuai spesifikasi (estimasi waktu, framework, bahasa pemrograman) tanpa menuliskan keseluruhan proyek. Suatu Field dapat dikaitkan dengan suatu Project sehingga progres proyek dihitung sebagai progres node pada roadmap, dan proyek dapat dihubungkan dengan direktori luar.
   - **Fitur Roadmap Pengembangan Lainnya:** *Document Extraction* (ekstraksi dokumen ke kumpulan Markdown), *Unix CLI Practice* (lokal / WSL di Windows / SSH), *Git Commit Tree Visualization* (sub-jenis Unix CLI Practice), *Template Workspace (SE Career Learning Path)*, *Architecture & Design System* (simulasi arsitektur + monitoring studi kasus), serta *Kustomisasi Tema* (CSS/JSON).

---

## 2. Tech Stack Aktual & Arsitektur Aplikasi

### Library Terpasang & Aktif (`package.json`)
- **Runtime & Bundler:** Electron (`^33.2.0`), `electron-vite`, Vite (`^5.4`), Electron Forge (`^8.0.1`)
- **UI Framework & Styling:** **Svelte 5 (Runes-only)**, Tailwind CSS v3 (`darkMode: 'class'`), tema **Atom One Dark / Light**
- **Tipografi:** Default sistem (**`Segoe UI`** & **`Consolas`**) + fallback font lokal variable `.woff2` (**`Roboto`** & **`Roboto Mono`**) serta deteksi font sistem via **`font-list`**
- **Visualisasi & Editor:** **`d3-force`** (Graf Pemahaman), **`@xyflow/svelte`** (Svelte Flow Roadmap DAG), **`monaco-editor`** (Coding Practice)
- **Markdown, Math, Diagram, & Code Tooling:** **`markdown-it`**, **KaTeX**, **`pele`** (`pele/lazy` untuk diagram Mermaid SVG), **`highlight.js/lib/core`**, **`prettier`**, **`sql-formatter`**, **`lucide-svelte`**
- **Direncanakan di `app-spec.md` (Belum Terpasang):** `plotly.js` *(jangan diimpor sebelum dipasang)*.

### Arsitektur Multi-Window & Proses Electron
- **Main Process (`src/main/`):**
  - Mengelola 2 `BrowserWindow` frameless (`mainWindow` + `settingsWindow` di `?window=settings`) dengan ikon aplikasi Silicon (`resources/icon.ico` / `resources/icon.png`).
  - Layanan inti: `index.js` (lifecycle & IPC), `fileService.js`, `fieldService.js`, `noteService.js`, `settingsService.js`, `roadmapService.js`, `practiceService.js`, `practiceParser.js` (domain + migrasi legacy), `aiChatService.js`, `acpService.js`, `acpMcpBridge.js`, `ai/*`, dan `utils/*` (`pathGuard`, `atomicFile`, `assetService`, `noteLinkResolver`, `mathEvaluator`, `practiceJson`, `practiceStorage`, `yamlLite`, `sessionSanitizer`, `acpSecurity`, `squirrelStartup`).
  - **Arsitektur AI (ACP + MCP):** Seluruh inferensi AI berjalan melalui **External ACP Agents (Agent Client Protocol)** melalui JSON-RPC 2.0 stdio dan **Localhost Streamable HTTP MCP Bridge** (`127.0.0.1:0`, server `silicon_app`).
- **Preload (`src/preload/index.js`):** Ekspos `window.api` via `contextBridge` (`window`, `system`, `settings`, `workspace`, `practice`, `ai`, `acp`) dengan `contextIsolation: true`, `nodeIntegration: false`, dan `sandbox: true`.
- **Renderer (`src/renderer/src/`):** 100% Svelte 5 runes; mendukung unified tab bar (`note`, `roadmap`, `skill`, `practice`, `practice-item`, `acp-registry`) serta pusat tampilan Graf Pemahaman (`graph`) dan perpustakaan bidang (`field-menu`).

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
│       └── skills/<slug>/SKILL.md# Built-in (pseudocode, learn, create-soal) + custom
├── Note A.md                     # Catatan Markdown (.md) bebas di root atau sub-folder mana saja
├── image1.png                    # Aset gambar, data, model 3D, PDF, slide, dll. bebas di workspace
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
5. **Integritas Data & Konkurensi AI/ACP:**
   - Gunakan atomic write (temp + `rename`) + per-file mutex + invalidasi cache konsisten untuk seluruh file JSON state.
   - Gunakan parser YAML aman (single-pass unescape, hormati single-quote YAML, blokir `__proto__`/`constructor`) agar perintah LaTeX (`\theta`, `\nabla`, `\rho`) tidak pernah rusak.
   - Gunakan katalog model dinamis langsung dari sesi agen ACP aktif tanpa silent model rewrite.
   - Gunakan `Map<sessionId, TurnContext>` + `initPromise` pada `AcpClientProcess`, pastikan tombol Cancel menghentikan giliran ACP aktif secara bersih, dan jaga pasangan `assistant(toolCalls)` <-> `role: 'tool'` di `llmHistory` tetap utuh.
6. **Performa, Modularitas (Anti God-File), & Kebersihan Komentar/Kode:**
   - Lazy-load modul berat (`monaco-editor`, `prettier`) agar startup chunk `dist/renderer/assets/App-*.js` tetap **< 1.5 MB**.
   - Gunakan `$state.raw` untuk `d3-force`/`@xyflow/svelte`, throttle streaming Markdown dengan `requestAnimationFrame` + sticky bottom scroll, dan hindari deep clone `JSON.parse(JSON.stringify(...))` per keystroke.
   - **Batas ukuran file:** Peringatan lunak > **600 baris**, wajib pecah > **1.000 baris**. Jangan menambah fitur besar baru ke dalam mega-file eksisting tanpa mengekstrak modul/komponen terisolasi.
   - **Komentar & Anti Dead Code:** Komentar hanya menjelaskan *mengapa* (invarian/trade-off), bukan mengulang *apa* yang dilakukan kode. Hapus komentar kontradiktif/basi (`FR-XX-XX`, `NUMERIC VM`, `~~~question`, `notes/<Field>/`), kode mati, komponen/ekspor tak terpakai, dan `$state` write-only.

---

## 5. Daftar Aturan Modular (`.rules/`), Dokumentasi Teknis, & Skill Review

- [`.rules/01-architecture-and-workspace.md`](./.rules/01-architecture-and-workspace.md) — Tech stack aktual, multi-window Electron, otorisasi workspace IPC, struktur `userData` & Workspace, path guard terpusat, atomic writes, jalur baca murni read-only, dan keamanan eksekusi kode/shell.
- [`.rules/02-ui-ux-and-design-system.md`](./.rules/02-ui-ux-and-design-system.md) — Zero Internal-Data Exposure, anti-placeholder wireframe, token semantik Atom One Dark/Light (`--on-accent`), tipografi `Segoe UI` / `Consolas` (fallback `Roboto` / `Roboto Mono`), aksesibilitas, dan standar layar utama.
- [`.rules/03-markdown-and-content-rendering.md`](./.rules/03-markdown-and-content-rendering.md) — Pipeline terpusat `markdown-it` + KaTeX + `pele` Mermaid + `highlight.js` + Wikilinks/Embeds/Footnotes, anti-XSS WYSIWYG, YAML round-trip aman LaTeX, serta skema JSON Latihan Soal (`.silicon/practice/questions/*.json`) & Latihan Coding (`coding/<slug>/problem.json`).
- [`.rules/04-ai-agents-skills-and-tools.md`](./.rules/04-ai-agents-skills-and-tools.md) — Arsitektur Dual-Mode (Direct LLM + ACP/MCP), built-in & custom `SKILL.md`, AI Tools & Batasan AI, katalog model, Zero-Fallback, integritas `llmHistory`, dan keamanan ACP/MCP.
- [`.rules/05-security-performance-and-code-quality.md`](./.rules/05-security-performance-and-code-quality.md) — Daftar periksa keamanan non-negotiable, anti-hidden state machines, side-effect hygiene, komentar & anti dead code, anggaran performa & bundle, batas ukuran file, serta gerbang verifikasi.
- [`.rules/06-clean-code-and-construction.md`](./.rules/06-clean-code-and-construction.md) — Aturan konstruksi kode bersih: anti komentar noise (terutama komentar HTML di komponen Svelte), *self-documenting code*, KISS/YAGNI/DRY (*Rule of Three*)/SRP/POLA, alur kontrol datar, *fail fast*, dan prioritas *readability* & *debuggability*.
- [`notebook-app/docs/README.md`](./notebook-app/docs/README.md) — Dokumentasi teknis terstruktur per subsistem & fitur utama aplikasi.
- [`.agents/skills/architecture-interview/SKILL.md`](./.agents/skills/architecture-interview/SKILL.md) — Skill wawancara arsitektur & desain berbasis risiko sebelum implementasi untuk mencegah *code smell* dan *design smell*.
- [`.agents/skills/code-review/SKILL.md`](./.agents/skills/code-review/SKILL.md) — Skill code review iteratif 5-pass khusus proyek Silicon.
- [`.agents/skills/clean-construction/SKILL.md`](./.agents/skills/clean-construction/SKILL.md) — Skill model-invoked untuk praktik konstruksi *clean code*, *self-documenting code*, *readability*, dan *debuggability* saat menulis fitur baru atau refactoring.

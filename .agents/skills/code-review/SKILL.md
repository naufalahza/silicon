---
name: code-review
description: Melakukan code review iteratif dan transparan khusus untuk proyek Notebook (Electron + electron-vite + Svelte 5 Runes + Tailwind CSS + Monaco + Svelte Flow + d3-force + ACP/MCP + Markdown/KaTeX). Gunakan skill ini saat diminta mereview PR/perubahan kode, mengaudit keamanan/performa/arsitektur, memverifikasi kesesuaian dengan spesifikasi di notebook-app/, atau memeriksa kualitas sebelum rilis.
---

# Notebook Project — Iterative Code Review Skill

Skill ini memandu proses **code review iteratif berbasis bukti** yang dirancang khusus untuk arsitektur, pola bug historis, dan standar kualitas proyek **Notebook** (`Electron 33 + electron-vite + Svelte 5 Runes + Tailwind CSS v3 + Markdown/KaTeX + Monaco + Svelte Flow + d3-force + ACP/MCP`).

## When to Use

- Pengguna meminta review kode menyeluruh, audit fitur baru, atau review diff/PR di repo ini.
- Sebelum melakukan refactor besar pada file inti (`aiChatService.js`, `acpService.js`, `practiceService.js`, `WorkspaceGraphView.svelte`, `NoteWysiwygEditor.svelte`, `FieldRoadmapView.svelte`, `SettingsWindow.svelte`).
- Setelah menambahkan IPC channel baru, AI tool baru, integrasi ACP/MCP, parser Markdown/YAML, atau komponen `{@html}` / `innerHTML`.
- Saat memverifikasi apakah kode masih sinkron dengan `notebook-app/app-spec.md`, `notebook-app/syntax.md`, `notebook-app/ui.md`, `.rules/`, dan `AGENTS.md`.

## Prinsip Utama Review

1. **Iteratif & Berbasis Subsistem (Jangan Sekali Sapu Dangkal):** Pecah review ke dalam 4–5 iterasi terfokus agar setiap lapisan (Main/IPC, AI/ACP/Practice Backend, Core Frontend/Editor, Chat/Practice UI, dan Build/Spec Verification) mendapat kedalaman analisis yang nyata.
2. **Transparan & Berbasis Bukti:** Setiap temuan wajib menyertakan `file:line`, cuplikan/fakta kode nyata, dampak konkret (eksploitabilitas atau kegagalan UX/data), dan perbaikan yang dapat langsung dieksekusi. Sampaikan juga kekuatan kode secara objektif—jangan membesar-besarkan masalah kecil atau menyembunyikan celah kritis.
3. **Verifikasi Silang:** Untuk temuan berisiko Critical/High (seperti path traversal, XSS, command injection, race condition), selalu verifikasi langsung sumber asli dan jalur panggilannya (caller -> IPC -> handler -> sink) sebelum melaporkan.

---

## Alur Review Iteratif (5 Pass)

### Pass 0 — Baseline Otomatis (Build & Static Hygiene Scan)
Jalankan pemeriksaan cepat sebelum membaca kode secara manual:
1. Jalankan `npm run build` untuk memeriksa:
   - Error kompilasi Vite/Svelte/Electron.
   - Ukuran bundle chunk renderer (`out/renderer/assets/App-*.js` — tandai sebagai temuan performa jika chunk awal > 1.5 MB akibat eager import `monaco-editor`/`prettier`).
2. Jalankan pemindaian statis (PowerShell di root proyek) untuk menemukan hotspot awal:
   - Sink XSS: `\{@html` dan `\.innerHTML\s*=` di `src/renderer/src/`.
   - Eksekusi & keamanan Electron: `shell\.openExternal`, `shell\.openPath`, `setWindowOpenHandler`, `will-navigate`, `sandbox:\s*false`, `node:vm`, `vm\.runInContext`, `child_process`, `cmd\.exe`, `shell:\s*true`, `eval\(`, `new Function`.
   - Kebocoran metadata internal UI: `FR-\d{2}-\d{2}`, `TEACHING_AGENT\.md`, `RESEARCH_AGENT\.md`, `\.silicon/`, nama file wireframe `.png`, atau teks placeholder/skeleton mentah.
   - Ukuran file (god-file detection): daftar file `.js`/`.svelte` dengan baris > 600 (peringatan) dan > 1.000 (wajib rencana dekomposisi).

### Pass 1 — Electron Core, Preload, IPC & Batas Filesystem
**Target:** `src/main/index.js`, `src/preload/index.js`, `src/main/fileService.js`, `src/main/noteService.js`, `src/main/fieldService.js`, `src/main/settingsService.js`, `src/renderer/index.html`, konfigurasi build.

Periksa secara ketat:
- **BrowserWindow & Navigation Security:**
  - `contextIsolation: true`, `nodeIntegration: false`, dan `sandbox: true` pada SEMUA `BrowserWindow` (`mainWindow` & `settingsWindow`).
  - `setWindowOpenHandler` wajib memvalidasi `new URL(url)` hanya mengizinkan `http:` dan `https:` sebelum memanggil `shell.openExternal`.
  - Kedua window wajib memasang guard `will-navigate` dan `will-redirect`.
  - CSP di `src/renderer/index.html` tidak boleh mengandung `'unsafe-inline'` pada `script-src` di produksi.
- **Path Traversal & Isolasi `.silicon/` (Khusus Windows & Symlink):**
  - Verifikasi guard path selalu mengecek `path.isAbsolute(rel)` (pada Windows, `path.relative('D:\\ws', 'C:\\Windows')` menghasilkan path absolut tanpa `'..'`, sehingga cek `rel.startsWith('..')` saja **GAGAL**!).
  - Verifikasi cek prefix direktori selalu memakai separator (`target.startsWith(root + path.sep)` atau `path.relative`), bukan `target.startsWith(root)` yang rentan sibling-directory bypass.
  - Verifikasi symlink/NTFS junction ditangani dengan `fs.realpath()` dan `fs.lstat()`.
  - Pastikan folder `.silicon/` (case-insensitive, termasuk varian `.silicon.` di NTFS atau `./.silicon/`) terblokir di SEMUA operasi baca/tulis/hapus file & catatan dan tersembunyi dari File Tree.
  - Pastikan IPC `readNote` / `saveNote` / `deleteNote` tidak pernah mengizinkan `workspacePath` kosong (`null`) jatuh ke `path.resolve(filePath)`.
- **Penyimpanan Kredensial & Integritas Data:**
  - API key cloud dan secret `customEnv` ACP wajib menggunakan `safeStorage` tanpa silent fallback ke base64 plaintext.
  - Penulisan file JSON/Markdown kritis (`.silicon/settings.json`, `.silicon/roadmaps.json`, `.silicon/session.json`, `index.json`, `installed.json`) harus atomik (temp file + rename) dan tidak mengalami race condition atau cache basi (`invalidateWorkspaceSettingsCache`).
  - Hindari `ipcRenderer.sendSync` dan `*Sync` FS I/O di jalur hot (resize/move/autosave).

### Pass 2 — AI Orchestration, ACP/MCP, Roadmap & Practice Backend
**Target:** `src/main/aiChatService.js`, `src/main/acpService.js`, `src/main/acpMcpBridge.js`, `src/main/roadmapService.js`, `src/main/practiceService.js`, `src/main/practiceParser.js`.

Periksa secara ketat:
- **Anti-RCE pada Output AI & Eksekutor Kode:**
  - **DILARANG KERAS** memakai `node:vm`, `eval`, atau `new Function` untuk mengeksekusi script komputasi dari LLM (`computationJs`)—`node:vm` bukan security sandbox! Wajib pakai parser matematika murni berbasis AST.
  - Eksekutor kode latihan (`practiceService.js`): cek bahwa `process.env` disaring ke allowlist minimal (tidak membocorkan token/env host), timeout mematikan seluruh *process tree* di Windows (`taskkill /pid <pid> /T /F`) dan POSIX (`-pid`), dan `isHidden` test case **disensor (redacted)** sebelum dikirim ke renderer via IPC.
- **Keamanan ACP & MCP Bridge:**
  - Registry & archive URL wajib `https:` (tolak `http:`/`file:`/private IP untuk mencegah SSRF); verifikasi SHA-256 wajib aktif atau meminta persetujuan eksplisit; ekstraksi arsip wajib bebas Zip-Slip/Tar-Slip; binary `resolvedExe` wajib diverifikasi berada di dalam `extractDir`; hindari `cmd.exe /c` dengan argumen manifest mentah; blokir env berbahaya (`NODE_OPTIONS`, `LD_PRELOAD`, `ELECTRON_RUN_AS_NODE`, `PATH`).
  - Localhost MCP HTTP server (`acpMcpBridge.js`): wajib autentikasi Bearer token per sesi/server (`crypto.timingSafeEqual`), validasi header `Host` (`127.0.0.1:<port>`), tolak `Origin` eksternal (anti DNS rebinding), hancurkan request > batas ukuran (`req.destroy()`), dan bersihkan seluruh SSE `keepAlive` timer saat shutdown.
- **Konkurensi, Streaming & Kebijakan Zero-Fallback:**
  - Cek tidak ada singleton mutable turn state (mis. `this.activeTurnContext`) yang bisa tertimpa saat chat dan practice berjalan bersamaan—gunakan `Map<sessionId, TurnContext>` dan lock `initPromise`.
  - Cek tombol Cancel benar-benar membatalkan turn direct LLM **dan** turn ACP.
  - Cek katalog model cloud menggunakan ID model produksi nyata (bukan ID fiktif seperti `gemini-3.8-flash` atau `claude-sonnet-5-5`).
  - Cek **Kebijakan Zero-Fallback**: pastikan tidak ada fallback diam-diam ke template statis 4–9 node, URL pencarian sintetis, atau bank soal lokal saat AI gagal atau output tidak lengkap.
- **Parser & Round-Trip Fidelity (`practiceParser.js`):**
  - Uji khusus karakter backslash LaTeX (`\theta`, `\tau`, `\nabla`, `\neq`, `\rho`, `\rightarrow`) saat serialize -> parse ulang YAML agar tidak rusak menjadi `\t`, `\n`, `\r`!
  - Cek fenced block `~~~question` tidak terpotong oleh backtick ```` ``` ```` di dalam prompt/explanation.

### Pass 3 — Core Frontend, Svelte 5 Runes, Editor, Graph, Roadmap & Settings
**Target:** `src/renderer/src/App.svelte`, `SettingsWindow.svelte`, `WorkspaceGraphView.svelte`, `NoteWysiwygEditor.svelte`, `FieldRoadmapView.svelte`, `RoadmapEditorInspector.svelte`, `RoadmapFlowNode.svelte`, `RoadmapGroupNode.svelte`, `FileTreeItem.svelte`, `CreateNoteModal.svelte`, `CreateWorkspaceModal.svelte`, `app.css`, `lib/markdown/*`, `lib/hotkeys.js`.

Periksa secara ketat:
- **Keamanan DOM & Markdown Rendering:**
  - Audit SEMUA `innerHTML` (terutama shortcut Markdown WYSIWYG seperti `# `, `- [ ] `, `> `) dan `{@html}`: pastikan teks mentah selalu di-escape (`escapeHtml` atau `textContent`), `MarkdownIt` menggunakan `html: false` + `md.validateLink` yang membatasi `http:`/`https:`/`#`, KaTeX memakai `trust: false`, dan placeholder math/wikilink tidak bisa memecah atribut HTML (`href`, `alt`).
- **Svelte 5 Runes & Siklus Hidup:**
  - Pastikan 100% Svelte 5 runes (tanpa campuran legacy `export let` / `$:` / `on:`).
  - Registrasi listener IPC (`window.api.*.on*`) di `onMount` **WAJIB sinkron sebelum `await` pertama** agar fungsi cleanup selalu mencabut listener meski komponen unmount lebih cepat.
  - Cek `ResizeObserver`, `MutationObserver`, `window.addEventListener`, dan `setTimeout`/`setInterval` selalu dibersihkan di cleanup/`onDestroy`.
  - Cek `beforeunload` / close flow tidak menelan async save penting secara diam-diam.
- **Performa Interaksi:**
  - Gunakan `$state.raw` untuk struktur graf besar (`d3-force`, `@xyflow/svelte`); hindari `feGaussianBlur` dan `transition-all` pada elemen SVG yang berubah 60fps.
  - Hindari serialisasi/cloning penuh (`JSON.parse(JSON.stringify(...))` atau full-document DOM/highlight rebuild) pada setiap keystroke.
  - Hindari duplikasi ID `<defs>`/`<linearGradient>`/`<clipPath>` SVG antar item list atau nama Field yang menormalisasi ke slug sama (mis. `C++` vs `C--`).
- **Standar UI, Tema Atom One & Zero Internal-Data Exposure:**
  - Periksa kontras di **Atom One Light** DAN **Atom One Dark** (jangan hardcode `text-[#21252B]` di atas `--accent-blue`/`--accent-red`; gunakan token semantik `--on-accent`).
  - Pastikan tidak ada artefak wireframe/skeleton mentah (seperti kotak kosong bergaris putus-putus), kode `FR-XX-XX`, nama file `.silicon/`/`*_AGENT.md`, atau ID internal mentah (`oauth-personal`, `selectedNode.id`, `step.toolName`) di teks UI.

### Pass 4 — AI Chat UI, ACP UI, Monaco Editor & Practice Solvers
**Target:** `AiFieldCreationChat.svelte`, `AiChatComposer.svelte`, `chatComposerUtils.js`, `AcpRegistryView.svelte`, `ExternalAgentsSettingsSection.svelte`, `AcpAgentIcon.svelte`, `MonacoEditor.svelte`, `codeFormatter.js`, `codeHighlight.js`, dan seluruh `lib/components/practice/*`.

Periksa secara ketat:
- **Race Conditions & Integritas State:**
  - Debounced draft save (`CodingPracticeWorkspace`) wajib mengunci `(targetPath, targetLanguage)` saat dijadwalkan dan membatalkan/flush saat berpindah soal atau unmount.
  - Evaluasi soal / ganti thread chat / buka roadmap wajib memakai sequence token (`requestSeq`) agar respons async lama tidak menimpa item yang baru dibuka.
  - Cek status badge untuk semua kasus batas (soal tunggal benar/salah/belum dijawab, multi-lapis `sub_questions`, debugging 2 tahap).
- **Monaco & Code Formatter:**
  - Pembaruan konten eksternal (Format / Reset) gunakan `executeEdits` + `pushUndoStop` (bukan `setValue`) agar `Ctrl+Z` tetap berfungsi.
  - Formatter kode kustom (`codeFormatter.js`) wajib aman terhadap Rust lifetime (`'a`), C++14 digit separator (`1'000`), blok komentar `/* ... */`, dan evict promise cache jika dynamic import gagal.
- **Streaming & Duplikasi Pipeline:**
  - Streaming Markdown di chat harus di-throttle (`requestAnimationFrame`) dan tidak membajak scroll saat user membaca ke atas.
  - Pastikan pipeline Markdown + KaTeX + highlight tidak diduplikasi secara terpisah antar editor, chat, roadmap, dan latihan.

### Pass 5 — Sinkronisasi Spesifikasi & Evaluasi Maintainability
Cocokkan implementasi aktual dengan dokumen terbaru di `notebook-app/`:
- `notebook-app/app-spec.md`: Roadmap ≥ 50 node topik, Probing 6–10 soal dasar, Latihan Soal (4 tipe jawaban + MC 5 opsi A–E + recursive `sub_questions`), Latihan Coding (LeetCode + Debugging + restricted/free language), Kesulitan 1–10 (AI cap 1–5, >5 hanya import/OCR), 4 SE Career Learning Paths, 5 AI Tools.
- `notebook-app/syntax.md`: Struktur workspace, frontmatter notes, format blok soal.
- `notebook-app/ui.md`: Default font (`Segoe UI` & `Consolas`, fallback `Roboto` & `Roboto Mono`), tema Atom One Dark/Light, dan aturan bahwa source code adalah acuan UI terbaru (bukan wireframe lama).
- Catat `notebook-app/functional-requirements.md` berstatus **deprecated** (hanya referensi historis).

---

## Rubrik Keparahan (Severity Rubric)

| Level | Kriteria | Contoh di Proyek Notebook |
| :--- | :--- | :--- |
| **CRITICAL** | RCE, arbitrary file read/write/delete, XSS yang mengeksekusi JS di renderer ber-IPC, atau sandbox escape. | `node:vm` escape pada `computationJs`; `shell.openExternal` tanpa allowlist protokol; Windows cross-drive path traversal; unescaped `innerHTML` di WYSIWYG + `'unsafe-inline'` CSP; MCP bridge tanpa autentikasi. |
| **HIGH** | Korupsi data diam-diam, race condition yang menimpa file/thread salah, fitur inti rusak, pelanggaran tegas Zero-Fallback, atau bottleneck performa berat. | Bug unescape YAML merusak `\theta`/`\nabla`; model cloud ID fiktif; draft-save race menimpa soal lain; `activeTurnContext` tunggal korup; status "Belum Dijawab" pada soal benar; `d3-force` + `feGaussianBlur` 60fps; bundle awal >10MB. |
| **MEDIUM** | Kehilangan data saat tutup jendela, kontras Light Mode rusak, kebocoran timer/memori moderat, duplikasi pipeline, drift spesifikasi sedang. | Unawaited async save di `beforeunload`; `text-[#21252B]` di Light Mode; hidden test case bocor di IPC; `confirmBeforeDelete` diabaikan; 3 pipeline Markdown terpisah; gap jumlah probing 3–5 vs 6–10. |
| **LOW** | Kode mati (unused imports/components), aksesibilitas minor, copywriting/ID internal minor, edge case non-kritis. | `PracticeQuestionCard.svelte` tidak dipakai; duplikasi SVG `<defs>` ID; tombol `role="button"` hanya menangani `Enter` tanpa `Space`. |

---

## Format Laporan Review Transparan

Selalu sajikan hasil review dalam struktur berikut:
1. **Ringkasan Eksekutif & Kesehatan Build** (metrik ukuran file, status `npm run build`, ukuran bundle, dan kekuatan nyata proyek).
2. **Temuan per Iterasi / Tingkat Keparahan (Critical -> High -> Medium -> Low)** — setiap item wajib memuat:
   - ID & Judul singkat
   - Lokasi persis (`file:line` dengan clickable link)
   - Bukti kode / mekanisme kegagalan
   - Dampak nyata pada pengguna/sistem
   - Rekomendasi perbaikan konkret
3. **Matriks Sinkronisasi Spesifikasi** (`app-spec.md`, `syntax.md`, `ui.md` vs kode aktual).
4. **Rencana Prioritas Perbaikan (Quick Wins -> Security Hardening -> Refactoring God-Files)**.

## Gotchas (Jebakan Umum di Proyek Ini)

- **Jangan tertipu `path.relative()` di Windows:** Di Windows, `path.relative('D:\\ws', 'C:\\evil')` mengembalikan `'C:\\evil'` (TIDAK dimulai dengan `'..'`). Selalu cek `path.isAbsolute(rel)`!
- **Jangan anggap `MarkdownIt({ html: false })` otomatis bebas XSS/RCE:** Periksa `md.validateLink`, `setWindowOpenHandler`, substitusi placeholder pasca-render (`applyMathPlaceholders`), dan mutasi `innerHTML` langsung di `NoteWysiwygEditor.svelte`.
- **Jangan anggap `node:vm` aman:** `Object.freeze({ Math })` tetap membocorkan host `Function` via `Math.constructor.constructor`.
- **Jangan gunakan `notebook-app/functional-requirements.md` atau wireframe lama sebagai kebenaran mutlak:** Cek `app-spec.md`, `ui.md`, dan source code terbaru—`functional-requirements.md` sudah `deprecated`.
- **Jangan mengulang perbaikan di satu tempat saja:** Proyek ini memiliki beberapa duplikasi (path guards, Markdown pipelines, YAML parsers). Selalu cek semua salinannya!

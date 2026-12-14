---
name: code-review
description: Melakukan code review iteratif dan transparan khusus untuk proyek Silicon (Electron + electron-vite + Svelte 5 Runes + Tailwind CSS + Monaco + Svelte Flow + d3-force + ACP/MCP + Markdown/KaTeX). Gunakan skill ini saat diminta mereview PR/perubahan kode, mencari hidden state machine/side effect/dead code/komentar basi, mengaudit keamanan/performa/arsitektur, memverifikasi kesesuaian dengan spesifikasi di notebook-app/, atau memeriksa kualitas sebelum rilis.
---

# Silicon Project — Iterative Code Review Skill

Skill ini memandu proses **code review iteratif berbasis bukti** yang dirancang khusus untuk arsitektur, pola bug historis, dan standar kualitas proyek **Silicon** (`Electron 33 + electron-vite + Svelte 5 Runes + Tailwind CSS v3 + Markdown/KaTeX/Pele + Monaco + Svelte Flow + d3-force + ACP/MCP`).

## When to Use

- Pengguna meminta review kode menyeluruh, audit fitur baru, pencarian *hidden state machine* / *unwanted side effects* / *useless comments & dead code*, atau review diff/PR di repo ini.
- Sebelum melakukan refactor besar pada file inti (`WorkspaceGraphView.svelte`, `aiChatService.js`, `NoteWysiwygEditor.svelte`, `FieldRoadmapView.svelte`, `SettingsWindow.svelte`, `acpService.js`, `roadmapService.js`, `practiceService.js`, `AiFieldCreationChat.svelte`, `RoadmapEditorInspector.svelte`, `index.js`).
- Setelah menambahkan IPC channel baru, AI tool baru, integrasi ACP/MCP, parser Markdown/YAML/JSON, atau komponen `{@html}` / `innerHTML`.
- Saat memverifikasi apakah kode masih sinkron dengan `notebook-app/app-spec.md`, `notebook-app/syntax.md`, `notebook-app/ui.md`, `notebook-app/docs/`, `.rules/`, dan `AGENTS.md`.

## Prinsip Utama Review

1. **Iteratif & Berbasis Subsistem (Jangan Sekali Sapu Dangkal):** Pecah review ke dalam 5 pass terfokus (Baseline + 4 Subsistem + Spec Sync) agar setiap lapisan mendapat kedalaman analisis nyata. Untuk audit repo penuh, jalankan Pass 1–4 secara paralel via subagent lalu verifikasi silang langsung temuan Critical/High.
2. **Transparan & Berbasis Bukti:** Setiap temuan wajib menyertakan `file:line`, cuplikan/fakta kode nyata hasil pembacaan langsung, dampak konkret (eksploitabilitas, korupsi data, stuck state, atau regresi UX), dan perbaikan yang dapat langsung dieksekusi. Sampaikan juga kekuatan kode secara objektif.
3. **Verifikasi Silang:** Untuk temuan Critical/High (path traversal, dangling symlink, RCE, SSRF, XSS, race condition, crash), selalu verifikasi langsung sumber asli dan jalur panggilannya (`caller -> IPC -> handler -> sink`) sebelum melaporkan.
4. **4 Lensa Lintas-Pass Wajib:** Pada **setiap** pass (1–4), wajib evaluasi keempat dimensi berikut:
   - **Hidden State Machines:** Boolean soup, sentinel temporal (`nextEditorModeOverride`, `isApplyingSessionState`, `suppressChangeEvent` tanpa `try/finally`), multi-variabel lifecycle window/turn, drag/pan tanpa cleanup `window.blur`, state eksklusif terpecah, dan transisi mundur/kontradiktif.
   - **Unwanted Side Effects:** Jalur baca yang diam-diam menulis disk/migrasi/hapus cache (*write-on-read*), cache-before-write poisoning, promise cache yang tidak di-evict pada `.catch`, `$effect` cascade / missing `untrack()`, listener IPC dipasang setelah `await`, mutasi argumen/DOM in-place, kebocoran timer/listener/subprocess.
   - **Useless / Stale / Misleading Comments & Dead Code:** Komentar literal/noise, komentar basi (`FR-XX-XX`, `NUMERIC VM`, `~~~question`, `notes/<Field>/`, `Sticky Apply Footer`), komentar bertentangan dengan kode (`font monospace` di atas `font-sans`, JSDoc salah tempat), kode/komponen/ekspor mati, cabang identik, dan `$state` write-only.
   - **Security, Concurrency, Performance, & UI Standards:** Sesuai daftar periksa per pass di bawah.

---

## Alur Review Iteratif (5 Pass)

### Pass 0 — Baseline Otomatis (Build, Tests, & Static Hygiene Scan)
Jalankan pemeriksaan cepat sebelum membaca kode secara manual:
1. Jalankan `npm run build` dan `npm test` untuk memeriksa:
   - Error kompilasi Vite/Svelte/Electron, status seluruh unit test (`tests/*.test.mjs`), dan warning bundler (mis. konflik static vs dynamic import yang merusak code splitting).
   - Ukuran bundle chunk renderer (`dist/renderer/assets/App-*.js` — tandai sebagai temuan performa jika chunk awal > **1.5 MB**; periksa juga `dist/renderer/index.html` untuk preload chunk berat yang tidak perlu).
2. Jalankan pemindaian statis (PowerShell di root proyek) untuk menemukan hotspot awal:
   - Sink XSS: `\{@html` dan `\.innerHTML\s*=` di `src/renderer/src/`.
   - Eksekusi & keamanan Electron: `shell\.openExternal`, `shell\.openPath`, `setWindowOpenHandler`, `will-navigate`, `sandbox:\s*false`, `node:vm`, `vm\.runInContext`, `child_process`, `cmd\.exe`, `shell:\s*true`, `eval\(`, `new Function`.
   - Sentinel / hidden state machine flags & `$effect` density: hitung jumlah `$effect` per komponen Svelte, cari pola `(suppress|skipNext|ignoreNext|isHydrat|isApplying|isSyncing|isInternal|pendingSave|nextEditorMode|lastLoaded|prevObserved)`.
   - Kebocoran metadata internal UI & komentar basi: `FR-\d{2}-\d{2}`, `TEACHING_AGENT\.md`, `RESEARCH_AGENT\.md`, `\.silicon/`, `oauth-personal`, `selectedNode\.id`, `step\.toolName`, `~~~question`, `NUMERIC VM`, `border-dashed`, `text-\[#21252B\]`, `TODO`/`FIXME`/`HACK`.
   - Ukuran file (god-file detection): daftar file `.js`/`.svelte` dengan baris > **600** (peringatan lunak) dan > **1.000** (wajib rencana dekomposisi).

### Pass 1 — Electron Core, Preload, IPC & Batas Filesystem
**Target:** `src/main/index.js`, `src/preload/index.js`, `src/main/fileService.js`, `src/main/noteService.js`, `src/main/fieldService.js`, `src/main/settingsService.js`, `src/main/utils/pathGuard.js`, `src/main/utils/atomicFile.js`, `src/main/utils/assetService.js`, `src/main/utils/noteLinkResolver.js`, `src/main/utils/sessionSanitizer.js`, `src/main/utils/squirrelStartup.js`, `src/renderer/index.html`.

Periksa secara ketat:
- **BrowserWindow, Preload, & Navigation Security:**
  - `contextIsolation: true`, `nodeIntegration: false`, dan `sandbox: true` pada SEMUA `BrowserWindow` (`mainWindow` & `settingsWindow`); tidak ada fallback `window.api = api` saat `!process.contextIsolated`.
  - `setWindowOpenHandler`, `will-navigate`, dan `will-redirect` aktif pada kedua window; `shell.openExternal` wajib melalui `new URL()` dengan allowlist `http:`/`https:`.
  - CSP di `src/renderer/index.html` bebas `'unsafe-inline'` pada `script-src`, memuat `object-src 'none'; base-uri 'self'; form-action 'none'`.
  - Anti-RCE lokal: `saveNoteFile` dibatasi ke `.md`/`.markdown`, dan `workspace:open-in-default-app` (`shell.openPath`) memblokir ekstensi executable OS (`.exe`, `.bat`, `.cmd`, `.ps1`, `.vbs`, `.lnk`, `.hta`, `.js`, `.msi`, `.scr`, `.dll`, dll.).
- **Otorisasi Workspace, Path Traversal, & Isolasi `.silicon/` (Windows & Symlink):**
  - Pastikan IPC Main Process memvalidasi `workspacePath` terhadap `activeWorkspaceContext.path` / allowlist terverifikasi (tolak `workspacePath` arbitrer dari renderer) dan tidak pernah membuat folder baru diam-diam pada `workspace:open-path`.
  - Verifikasi `pathGuard.js` memeriksa `path.isAbsolute(rel)` (anti cross-drive `D:\` -> `C:\`), menolak **NTFS Alternate Data Streams (`:`)**, menggunakan `fs.realpath()` + **`fs.lstat()` saat `ENOENT`** (anti dangling-symlink write-escape), tidak men-dereference symlink sebelum delete/rename/move, dan memblokir `.silicon` (case-insensitive + trailing dot `.silicon.`).
  - Pastikan operasi `.silicon/ai/skills/` di `settingsService.js` juga melewati `resolveSafeSubpath`.
- **State Machine, Cache, Kredensial, & Read/Write Purity:**
  - Audit lifecycle `settingsWindow` (`createPromise`, antrean `pendingContextPayload`, `workspaceContextEpoch`), `activeWorkspaceContext`, dan `win.getNormalBounds()`.
  - Audit cache global di `settingsService.js`: pastikan cache diperbarui *setelah* atomic write sukses, `getProviderCredentialStatuses()` tidak menimbun plaintext API key ke heap, dan tidak ada silent Base64 plaintext fallback saat `safeStorage` tidak tersedia.
  - Pastikan jalur baca (`workspace:load-data`) murni read-only (tidak scaffold/migrasi/invalidate cache), dan hindari `*Sync`/`ipcRenderer.sendSync` di jalur hot.

### Pass 2 — AI Orchestration, ACP/MCP, Roadmap & Practice Backend
**Target:** `src/main/aiChatService.js`, `src/main/acpService.js`, `src/main/acpMcpBridge.js`, `src/main/roadmapService.js`, `src/main/practiceService.js`, `src/main/practiceParser.js`, `src/main/ai/*`, `src/main/utils/*`.

Periksa secara ketat:
- **Anti-RCE, Sandbox Eksekutor, & Evaluator Matematika:**
  - **Dilarang keras** `node:vm`, `eval`, atau `new Function`. Verifikasi `mathEvaluator.js` memiliki depth guard pada seluruh cabang rekursi (`parseUnary`, `parseExponentiation`) dan menolak nilai boolean pada `ReturnStmt`.
  - Eksekutor kode latihan (`practiceService.js`): `process.env` disaring ke allowlist minimal, timeout mematikan seluruh *process tree* di Windows (`taskkill /pid <pid> /T /F`) dan POSIX (`-pid`), dan `isHidden` test case disensor sebelum dikirim lewat IPC (tanpa fallback ke `allCases` saat `includeHidden === false`).
- **Keamanan ACP & MCP Bridge:**
  - URL registry & archive wajib `https:` dengan **`redirect: 'manual'`** dan validasi setiap hop sebelum request dijalankan; blokir IP privat/loopback/CGNAT/NAT64 dan **IPv4-mapped IPv6 (`::ffff:`)**; validasi URL sebelum `fs.rm(installDir)`; SHA-256 wajib atau konfirmasi eksplisit; bebas Zip-Slip/Tar-Slip & symlink; containment `resolvedExe`; tanpa `cmd.exe /c` dengan argumen mentah; `customEnv` terenkripsi `safeStorage` + disaring `sanitizeRegistryEnv`.
  - `fs/write_text_file` & auto-approve `session/request_permission` wajib **fail-closed** (tidak boleh percaya `_meta.mcp.server` mentah dari agen).
  - MCP HTTP bridge (`acpMcpBridge.js`): Bearer token (`crypto.timingSafeEqual`), validasi `Host` & `Origin`, `req.destroy()` saat payload melebihi batas, `try/catch` pada SSE `res.write`, batas klien SSE, dan ref-checked `unregisterMcpTurnHandler`.
- **State Machine, Konkurensi, Read Purity, Batasan AI, & Kebijakan Zero-Fallback:**
  - `AcpClientProcess` wajib memakai `Map<sessionId, TurnContext>` + `initPromise` + `_rejectAllPending` di `kill()` + cleanup session probe ephemeral.
  - `ACTIVE_CHAT_TURNS` dan `cancelActiveChatTurn` wajib mencakup Direct LLM **dan** ACP; cek `llmHistory` tidak menghasilkan dangling `tool_use` atau orphan `role: 'tool'` di `confirmAndLinkTopicFromThread`, `answerPendingQuestion`, maupun `optimizeLlmHistoryForRequest`; cek rollback error tidak mendesinkronkan mutasi disk.
  - Cek **Batasan AI (`app-spec.md`)**: AI tidak menulis catatan materi kecuali diminta eksplisit, dan tidak membangun roadmap jika materi/sumber relevan belum mencukupi.
  - Cek read paths (`listPracticeItems`, `loadAllWorkspaceRoadmaps`, `fetchAcpAgentModels`) tidak diam-diam memigrasi/menghapus/menulis ulang file, dan cek `resolveChatMentionsContext` meneruskan `fields` ke loader roadmap.
  - Cek debugging 2-tahap tidak mengunci balik `unlocked: false` jika sudah `unlocked`/`solved`, dan seluruh operasi evaluasi/draft practice memakai atomic read-modify-write di dalam mutex.
  - Cek katalog model (`modelCatalog.js`) konsisten dengan standar proyek (`gemini-4-hydrogen`, `claude-sonnet-5-5`, `gpt-6.2-sol` + model produksi valid; tidak ada ID fiktif/usang di luar `LEGACY_CLOUD_MODEL_ALIASES` dan tidak ada silent substring model rewrite).
  - Cek **Kebijakan Zero-Fallback**: tidak ada fallback diam-diam ke template roadmap statis 4–9 node (`FIELD_ROADMAP_TEMPLATES` / `buildDynamicRoadmapForField`), URL pencarian sintetis, atau bank soal lokal.
- **Storage JSON & Legacy Parser (`practiceJson.js`, `practiceStorage.js`, `practiceParser.js`, `yamlLite.js`):**
  - Verifikasi berkas kanonis `.silicon/practice/questions/*.json` & `coding/<slug>/problem.json` ditulis secara atomik.
  - Verifikasi `yamlLite.js` bebas prototype pollution (`__proto__`/`constructor`), menghormati single-quote YAML, dan menjaga backslash LaTeX (`\theta`, `\tau`, `\nabla`, `\rho`). Identifikasi dead serializers di `practiceParser.js`.

### Pass 3 — Core Frontend, Svelte 5 Runes, Editor, Graph, Roadmap & Settings
**Target:** `src/renderer/src/App.svelte`, `SettingsWindow.svelte`, `WorkspaceGraphView.svelte`, `GraphFilterPopover.svelte`, `GraphGroupPopover.svelte`, `GraphSettingsPanel.svelte`, `lib/graph/*`, `NoteWysiwygEditor.svelte`, `NotePropertiesPanel.svelte`, `FieldRoadmapView.svelte`, `RoadmapEditorInspector.svelte`, `RoadmapFlowNode.svelte`, `RoadmapGroupNode.svelte`, `FileTreeItem.svelte`, `CreateNoteModal.svelte`, `CreateWorkspaceModal.svelte`, `app.css`, `lib/markdown/*`, `lib/hotkeys.js`, `lib/roadmapReferences.js`.

Periksa secara ketat:
- **Keamanan DOM & Markdown Rendering:**
  - Audit semua `innerHTML` dan `{@html}`: teks mentah selalu di-escape (`escapeHtml` / `textContent`), `MarkdownIt({ html: false })` + `safeLink.js` (`http:`/`https:`/`#`), KaTeX `trust: false`, tidak ada placeholder statis `@@...@@` yang bisa menembus atribut HTML (`href`/`alt`/`data-mermaid`) atau blok kode, dan sanitasi nama font sebelum inline `style=""`.
- **Hidden State Machines, Svelte 5 Lifecycle, & Side Effects:**
  - 100% Svelte 5 runes; registrasi listener IPC (`window.api.*.on*`) di `onMount` **WAJIB sinkron sebelum `await` pertama**.
  - Audit sentinel temporal (`nextEditorModeOverride`, `prevObservedField`, `lastSyncedField`, sentinel hidrasi), boolean soup seleksi/panel/popover, serta drag/pan/resize yang lupa cleanup pada `window.blur`.
  - Audit `persistNote` & `loadNoteIntoEditor` (wajib capture `targetPath`/`saveSeq`/`loadSeq` sebelum `await`), `FieldRoadmapView.flushPendingPersist()` (wajib return Promise agar bisa di-`await`), `SettingsWindow` `onContextChanged` saat `inFlightSavePromise` aktif, dan `beforeunload` yang melewati flush catatan/roadmap/coding.
  - Audit `mermaidRenderer.js` (eviction `peleModulePromise` saat gagal & cleanup `window` `keydown` listener saat modal zoom diganti/destroy).
- **Performa, UI Standards, & Zero Internal-Data Exposure:**
  - Gunakan `$state.raw` untuk `d3-force`/`@xyflow/svelte`, hindari `JSON.parse(JSON.stringify(...))` per keystroke, hindari `editorDomToMarkdown()` ganda, hindari kolisi ID `<radialGradient>` SVG (`C++` vs `C--`), dan laporkan error lazy-load secara transparan (jangan `.catch(() => {})`).
  - Periksa kontras Light & Dark (`var(--on-accent)`, bukan `text-[#21252B]`), larangan `border-dashed` wireframe, larangan URL pencarian sintetis di `roadmapReferences.js`, dan larangan eksposur ID internal (`selectedNode.id`, `selectedGroup.id`, `selectedEdge.id`).

### Pass 4 — AI Chat UI, ACP UI, Monaco Editor & Practice Solvers
**Target:** `AiFieldCreationChat.svelte`, `AiChatComposer.svelte`, `chatComposerUtils.js`, `AcpRegistryView.svelte`, `ExternalAgentsSettingsSection.svelte`, `AcpAgentIcon.svelte`, `MonacoEditor.svelte`, `codeFormatter.js`, `codeHighlight.js`, dan seluruh `lib/components/practice/*`.

Periksa secara ketat:
- **Hidden State Machines & Race Conditions:**
  - Cek `requestSeq` & `targetPath` guard pada seluruh operasi async (`openThreadById`, `openLinkedTopicThread`, `handleFormatCode`, `handleEvaluateBugIdentification`, `handleRun*`, `handleSubmit*`, `handleReset*`, `openPracticeFile`, `refreshList`, `loadRegistry`, `loadInstalledAgents`, `refreshWorkspaceSkills`).
  - Cek `try/finally` pada `suppressChangeEvent` (`MonacoEditor`), `isApplyingSessionState` (`PracticeHubView`), dan reset `isCancelingTurn` saat cancel IPC gagal; cek `mdTab` reset setelah Coba Ulang; cek debugging Tahap 1 (`bugIdentification.selected === optKey`, bukan `bugSelectedOption`).
  - Cek `AiChatComposer`: tidak pakai `tick().then()` untuk `renderDomFromText`, guard `isBusy`/`e.isComposing` di `handleKeydown`, sinkronisasi indeks highlight vs Enter, `resetDraft()` hanya setelah `onSubmit` sukses, dan `dedupeKey` unik per node pada `chatComposerUtils.js`.
- **Monaco, Code Formatter, & Promise Caching:**
  - Pembaruan teks dokumen sama (Format/Reset) pakai `pushUndoStop` + `executeEdits` (bukan `setValue` yang menghapus `Ctrl+Z`); `monacoRuntimePromise` di `<script module>` dengan eviction `.catch`; `editorReady` reaktif untuk `$effect`.
  - `codeFormatter.js`: evict promise cache pada `.catch`, lacak `/* ... */` lintas baris pada semua pass, hormati Rust lifetimes (`'a`), C++14 digit separators (`1'000`), triple-quoted string Python, dan sinkronisasi alias `jsx`/`tsx`/`md`/`htm` di `codeHighlight.js`.
- **Streaming, Keamanan UI, & Kebersihan Kode:**
  - Throttle streaming Markdown dengan `requestAnimationFrame` + *sticky bottom scroll*; validasi `https:` di `AcpAgentIcon.svelte`; pastikan tombol `data-action="copy-code"` berfungsi; perluas filter kesulitan Practice Hub ke `1–10`; periksa kebocoran `step.toolName`/`oauth-personal`/`agent.id`, `border-dashed`, `text-[#21252B]`, dan dead code (`PracticeQuestionCard.svelte`, `formatMarkdownCodeBlocks`, write-only `$state`).

### Pass 5 — Sinkronisasi Spesifikasi & Evaluasi Maintainability
Cocokkan implementasi aktual dengan dokumen terbaru di `notebook-app/` dan `.rules/`:
- `notebook-app/app-spec.md`: Prasyarat sumber belajar, Roadmap ≥ 50 node topik disimpan di Perpustakaan, Probing awal, Knowledge Graph, Discovery-Based Learning & **Batasan AI** (tidak membuat catatan materi kecuali diminta eksplisit; tidak membuat roadmap jika materi relevan belum cukup), Latihan Soal (4 tipe jawaban + MC default 5 opsi / 2 Benar-Salah + recursive `sub_questions` + proses pengerjaan teks/gambar), Latihan Coding (Implementasi + Debugging 2-tahap + restricted/free language), Kesulitan 1–10 (AI cap 1–5, >5 hanya impor/OCR), Project-Based Learning (keterkaitan Field/roadmap & direktori luar), 5 kategori AI Tools (CRUD file, web search, shell script, visualisasi sederhana, buat soal), dan Roadmap Pengembangan.
- `notebook-app/syntax.md`: Struktur workspace bebas (`.silicon/` tersembunyi, JSON practice), frontmatter notes.
- `notebook-app/ui.md`: Default font (`Segoe UI` & `Consolas`, fallback `Roboto` & `Roboto Mono`), tema Atom One Dark/Light, source code sebagai acuan UI terbaru.
- Verifikasi konsistensi internal antar `AGENTS.md`, `README.md`, `.rules/*.md`, `notebook-app/docs/*.md`, dan `SKILL.md` sendiri agar tidak ada kontradiksi atau korupsi dokumen.

---

## Rubrik Keparahan (Severity Rubric)

| Level | Kriteria | Contoh di Proyek Silicon |
| :--- | :--- | :--- |
| **CRITICAL** | RCE, arbitrary file read/write/delete, crash deterministik melumpuhkan fitur inti, XSS ber-IPC, atau sandbox/env/hidden-test leak parah. | Bypass `workspacePath` IPC; dangling symlink & NTFS ADS di `pathGuard`; `saveNote` + `shell.openPath` RCE; `const registryUrl` crash di `fetchAcpRegistry`; `activeTurnContext` tunggal korup; runner kode bocorkan `process.env` & hidden test case. |
| **HIGH** | Korupsi data diam-diam, race condition menimpa tab/file/thread salah, stuck state machine, write-on-read/cache poisoning, pelanggaran tegas Zero-Fallback, atau bottleneck performa berat. | `persistNote` menimpa tab baru; IPC listener setelah `await` di `onMount`; `listPracticeItems`/`loadAllWorkspaceRoadmaps` write-on-read; `resolveChatMentionsContext` selalu `{}`; placeholder statis KaTeX attribute breakout; `codeFormatter` merusak Rust/C++; `MonacoEditor` `setValue` hapus undo & `suppressChangeEvent` tanpa `try/finally`; `dedupeKey` buang `@roadmap-node` ke-2+; `customEnv` plaintext + SSRF `redirect: 'follow'`. |
| **MEDIUM** | Kehilangan data saat tutup jendela, kontras Light Mode rusak, kebocoran timer/listener moderat, duplikasi pipeline, dead code signifikan, atau drift spesifikasi sedang. | `beforeunload` lewati flush catatan/roadmap/coding; `mermaidRenderer` bocor `keydown` listener; `text-[#21252B]` di Light Mode; `selectedNode.id`/`step.toolName`/`oauth-personal` di UI; filter kesulitan hanya 1–5; komentar menyesatkan (`font monospace` di atas `font-sans`); dead serializers di `practiceParser.js`. |
| **LOW** | Kode/file mati kecil, aksesibilitas minor, noise comments, atau edge case non-kritis. | `PracticeQuestionCard.svelte` mati; `isAppQuitting` / `isLinkedFromCreation` write-only; `border-dashed` wireframe; JSDoc salah tempat; tombol `role="button"` tanpa `Space`. |

---

## Format Laporan Review Transparan

Selalu sajikan hasil review dalam struktur berikut:
1. **Ringkasan Eksekutif & Kesehatan Build** (status `npm run build` & `npm test`, ukuran bundle, god-file metrics, dan kekuatan nyata proyek).
2. **Temuan Terstruktur** (dikelompokkan berdasarkan prioritas **Critical -> High -> Medium -> Low**, dengan tag kategori `[Hidden State Machine]`, `[Unwanted Side Effect]`, `[Useless/Stale Comment & Dead Code]`, atau `[Security/Perf/UI]`):
   - ID & Judul singkat
   - Lokasi persis (`file:line` dengan clickable `file://` link)
   - Bukti kode / mekanisme kegagalan
   - Dampak nyata pada pengguna/sistem
   - Rekomendasi perbaikan konkret
3. **Matriks Sinkronisasi Spesifikasi & Dokumen Aturan** (`app-spec.md`, `syntax.md`, `ui.md`, `notebook-app/docs/`, `AGENTS.md`, `README.md`, `.rules/`, `SKILL.md`).
4. **Rencana Prioritas Perbaikan (P0 Security/Crash -> P1 State/Race/Side Effects -> P2 Perf/UI/Hygiene -> Refactoring God-Files)**.

## Gotchas (Jebakan Umum di Proyek Ini)

- **Jangan tertipu `path.relative()` maupun `fs.realpath()` di Windows:** `path.relative('D:\\ws', 'C:\\evil')` tidak dimulai dengan `'..'`, sehingga cek `path.isAbsolute(rel)` wajib; `fs.realpath()` melempar `ENOENT` pada **dangling symlink**, sehingga wajib cek `fs.lstat()` sebelum menganggap segmen tidak ada; tolak juga NTFS ADS (`:`).
- **Jangan anggap `MarkdownIt({ html: false })` otomatis bebas XSS/attribute breakout:** Periksa `safeLink.js`, substitusi placeholder pasca-render (`applyMathPlaceholders`), dan mutasi `innerHTML` di `NoteWysiwygEditor.svelte`.
- **Jangan anggap fungsi `load*`/`list*`/`get*` aman tanpa efek samping:** Selalu cek apakah jalur baca diam-diam memanggil `scaffold*`, `migrate*`, `write*`, `invalidate*`, atau memutasi objek argumen in-place.
- **Jangan anggap flag boolean guard aman tanpa `try/finally`:** Setiap `suppressChangeEvent = true` atau `isApplyingSessionState = true` tanpa `finally` dapat mematikan fitur selamanya saat terjadi error.
- **Jangan gunakan wireframe lama (`notebook-app/_assets/wireframe/`) sebagai kebenaran mutlak:** Cek `app-spec.md`, `software-requirement-specification.md`, `ui.md`, `modelCatalog.js`, dan source code terbaru.
- **Jangan mengulang perbaikan di satu tempat saja:** Proyek ini masih memiliki beberapa duplikasi historis—selalu audit seluruh salinannya!

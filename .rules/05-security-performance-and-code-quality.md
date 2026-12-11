# Rule 05: Security Hardening, State & Side-Effect Hygiene, Performance Budgets, & Code Review Gate

> Disusun dari hasil audit kode iteratif menyeluruh pada codebase `src/main/`, `src/preload/`, dan `src/renderer/`. Seluruh aturan di dokumen ini merupakan **invarian rekayasa wajib** untuk setiap perubahan baru maupun refactoring.

## 1. Daftar Periksa Keamanan Non-Negotiable

Setiap PR atau perubahan kode **wajib** memenuhi seluruh invarian berikut sebelum dianggap selesai:

1. **Otorisasi Workspace & Path Guard Tunggal di Windows:**
   - Main Process adalah satu-satunya otoritas `workspacePath` (validasi terhadap `activeWorkspaceContext.path` atau allowlist workspace terverifikasi; tolak `workspacePath` arbitrer dari renderer IPC).
   - Wajib melalui satu modul utilitas path bersama (`src/main/utils/pathGuard.js`, termasuk operasi `.silicon/ai/skills/` via `resolveSafeSubpath`)—bukan cek `startsWith` atau `sanitizeFileName` ad-hoc.
   - Wajib memeriksa `path.isAbsolute(rel)` setelah `path.relative(realRoot, realTarget)` untuk memblokir lintas-drive Windows (`D:\` -> `C:\`), menolak **NTFS Alternate Data Streams (`:`)**, dan menggunakan `fs.realpath()` + `fs.lstat()` (**termasuk cek `lstat` saat `ENOENT` untuk menutup dangling-symlink write-escape**).
   - Wajib memblokir segmen `.silicon` (case-insensitive + trailing dot `.silicon.`) di seluruh operasi baca/tulis/hapus catatan, file, aset, AI tool, dan ACP.
2. **Protocol Allowlist, Anti-SSRF, & Anti-RCE Lokal:**
   - `setWindowOpenHandler`, `will-navigate`, `will-redirect`, `openExternal`, `md.validateLink` (`safeLink.js`), dan `AcpAgentIcon` (`https:` saja) hanya boleh mengizinkan protokol tervalidasi via `new URL()`.
   - Tolak `file://`, `smb://`, `ms-msdt:`, `search-ms:`, `data:`, `javascript:`, protocol-relative `//`, dan path relatif yang dapat resolve menjadi `file://` di Electron produksi.
   - Batasi `saveNoteFile` hanya untuk `.md`/`.markdown`, dan blokir ekstensi executable OS (`.exe`, `.bat`, `.cmd`, `.ps1`, `.vbs`, `.lnk`, `.hta`, `.js`, `.msi`, `.scr`, `.dll`, dll.) pada `shell.openPath()`.
3. **Zero Untrusted Code Evaluation & Sandboxed Practice Runner:**
   - **Dilarang keras** menggunakan `node:vm`, `eval()`, atau `new Function()` pada output LLM atau input user (gunakan `mathEvaluator.js` dengan depth guard penuh & penolakan boolean pada `ReturnStmt`).
   - Eksekusi kode latihan (`practiceService.js`) wajib menyaring `process.env` ke allowlist minimal, mematikan seluruh *process tree* saat timeout (`taskkill /pid <pid> /T /F` di Windows, `-pid` di POSIX), dan menyensor hidden test case (`isHidden: true`) dari payload IPC.
   - Parser YAML (`yamlLite.js`, `noteProperties.js`) wajib memblokir `__proto__`, `constructor`, `prototype` (anti prototype pollution).
4. **Zero Unescaped `innerHTML`, Anti-Attribute Breakout, & Strict CSP:**
   - Jangan pernah menyisipkan `textContent` atau hasil regex Markdown ke `innerHTML` tanpa `escapeHtml()` / DOM API (`textContent`).
   - Dilarang memakai substitusi placeholder statis (`@@...@@`) global pada string HTML yang bisa menembus atribut HTML (`href`, `alt`, `data-mermaid`) atau blok kode.
   - Pertahankan `sandbox: true`, `contextIsolation: true`, `nodeIntegration: false`, dan hilangkan `'unsafe-inline'` dari `script-src` pada CSP produksi.
5. **ACP & MCP Hardening:**
   - MCP bridge lokal wajib Bearer token + cek `Host`/`Origin` + `try/catch` SSE `res.write` + batas klien SSE.
   - ACP `fs/write_text_file` & auto-approve `session/request_permission` wajib **fail-closed** (jangan percaya metadata `_meta.mcp.server` mentah dari agen).
   - ACP installer/spawner wajib `https:`, **`redirect: 'manual'`** dengan validasi tiap hop, blokir IP privat & IPv4-mapped IPv6 (`::ffff:`), validasi URL sebelum `fs.rm(installDir)`, verifikasi SHA-256, bebas Zip-Slip/Tar-Slip, containment `resolvedExe`, tanpa `cmd.exe /c` dengan argumen mentah, serta `safeStorage` + `sanitizeRegistryEnv` untuk `customEnv`.

---

## 2. Anti-Hidden State Machines & Side-Effect Hygiene

1. **Eksplisitkan State Machine (Anti Boolean Soup & Sentinel Temporal):**
   - Ganti kombinasi boolean/pointer yang saling eksklusif (`selectedNodeId`/`selectedGroupId`/`selectedEdgeId`, `isFileTreeOpen`/`isChatPanelOpen`/`isThreadsPanelOpen`, 9 menu popover di editor, `isSettingsWindowReady`/`shouldShowSettingsWhenReady`) dengan **discriminated union** atau **enum state eksplisit** (`closed | creating | loading | ready`).
   - Hindari variabel sentinel temporal (`nextEditorModeOverride`, `prevObservedField`, `lastLoadedWorkspacePath`, `isApplyingSessionState`) yang bergantung pada urutan eksekusi `$effect`.
   - Setiap flag guard/suppress sementara (`suppressChangeEvent`, `isApplyingSessionState`, `isCancelingTurn`, `isEvaluating*`) **WAJIB** menggunakan **`try { ... } finally { ... }`** agar tidak pernah stuck `true` saat terjadi exception atau kegagalan IPC.
   - Setiap state interaksi pointer global (`isDragging`, `isPanning`, `activeResizer`, splitter drag) wajib direset pada **`window.blur`** selain `window.mouseup` dan dibersihkan saat unmount.
   - Transisi progresif tidak boleh mengalami regresi yang kontradiktif (mis. debugging 2-tahap tidak boleh menyetel `unlocked: false` jika sudah pernah `unlocked`/`solved`).
2. **Jalur Baca Murni Read-Only (Anti Write-on-Read & Hidden Mutations):**
   - Fungsi/IPC yang secara semantik bersifat baca (`workspace:load-data`, `listPracticeItems`, `loadAllWorkspaceRoadmaps`, `getProviderCredentialStatuses`, `readWorkspaceSession`, `parse*`, `compute*`) **dilarang** melakukan side effect tersembunyi: tidak boleh membuat direktori, memigrasi/menghapus file, menulis ulang `.silicon/*.json`, menghapus cache, mendekripsi seluruh secret ke heap, atau memutasi objek argumen in-place.
   - Jalankan scaffolding & migrasi hanya secara eksplisit satu kali saat membuka/membuat workspace dengan per-workspace promise lock.
3. **Atomic Writes, Cache Consistency, & Promise-Cache Eviction:**
   - Semua file JSON state (`app-settings.json`, `ai-credentials.json`, `.silicon/settings.json`, `.silicon/roadmaps.json`, `.silicon/session.json`, `threads/index.json`, `acp/installed.json`, `recent-workspaces.json`, `window-state.json`) wajib ditulis secara atomik (temp file + `rename` dengan retry Windows via `atomicFile.js`) di dalam **per-file async mutex** (`withFileLock`, re-read di dalam lock untuk pola read-modify-write).
   - Perbarui cache memori **hanya setelah** penulisan disk berhasil (anti cache-poisoning), dan selalu panggil `invalidateWorkspaceSettingsCache(workspacePath)` bila `.silicon/settings.json` diubah.
   - Setiap promise cache tingkat modul (`loadPele`, `loadPrettierStandalone`, `loadPrettierPlugin`, `loadSqlFormatter`, `loadMonacoRuntime`) **wajib** diletakkan di module scope (`<script module>` pada Svelte) dan **mengevict cache pada `.catch`** agar error transien tidak merusak fitur permanen.
4. **Svelte 5 Lifecycle, `$effect` Hygiene, & Async Race Safety:**
   - Daftarkan seluruh listener IPC (`window.api.*.on*`) secara **sinkron di bagian atas `onMount` sebelum `await` pertama** agar fungsi cleanup selalu mencabut listener meski komponen unmount lebih cepat.
   - Bersihkan seluruh `setTimeout`, `setInterval`, `ResizeObserver`, `MutationObserver`, modal global (`mermaidRenderer`), dan `window.addEventListener` pada cleanup/`onDestroy`.
   - Di dalam `$effect`, bungkus pembacaan state/callback non-trigger dengan `untrack()`, hindari mutasi DOM langsung yang berkonflik dengan Svelte, dan jangan tunda pembaruan DOM input ke `tick().then()` yang merusak urutan submit/reset.
   - Setiap operasi async (buka/simpan catatan, ganti workspace, ganti thread chat, simpan roadmap, evaluasi/reset soal, format/run/submit coding, load registry) **wajib** meng-capture `(targetPath, targetLang, requestSeq)` **sebelum `await`** dan memverifikasinya di blok **`try`, `catch`, maupun `finally`**.
   - Koordinasikan flush penutupan jendela dengan Electron Main Process (`close` event -> async flush IPC -> `destroy()`) alih-alih mengandalkan unawaited async save di `beforeunload`.
5. **Monaco Undo Preservation & Formatter Safety:**
   - Pembaruan teks eksternal pada dokumen yang sama di `MonacoEditor.svelte` (Format / Reset) gunakan `pushUndoStop()` + `executeEdits()` + `pushUndoStop()` agar `Ctrl+Z` tetap berfungsi; gunakan `setValue()`/swap model hanya saat dokumen/bahasa berganti.
   - Formatter kode kustom (`codeFormatter.js`) wajib melacak blok komentar `/* ... */` lintas baris pada semua pass, menghormati Rust lifetimes (`'a`), C++14 digit separators (`1'000`), dan tidak memotong spasi dalam triple-quoted string Python.

---

## 3. Anggaran Performa & Ukuran Bundle

1. **Lazy Loading Dependensi Berat:**
   - **Target startup chunk utama (`dist/renderer/assets/App-*.js`):** Jaga tetap ramping (**< 1.5 MB**).
   - Muat `MonacoEditor` / `CodingPracticeWorkspace`, `prettier` plugins, `AcpRegistryView` (jangan statis di `App.svelte` sekaligus dinamis di `WorkspaceGraphView.svelte`), dan tampilan sekunder secara dinamis hanya saat tab terkait dibuka.
   - Kegagalan dynamic import **tidak boleh** ditelan `.catch(() => {})`—tampilkan pesan error transparan + tombol Coba Lagi.
2. **Reaktivitas Berkecepatan Tinggi (60fps):**
   - Gunakan `$state.raw` untuk array node/edge `d3-force` dan `@xyflow/svelte`.
   - Jangan memasang `<feGaussianBlur>` atau `transition-all` pada elemen SVG yang diperbarui di setiap tick fisika; hindari komputasi berat (PCA aura, `scheduleSessionSave`) di setiap pixel pan/zoom.
   - Throttle render Markdown saat streaming AI dengan `requestAnimationFrame` + *sticky bottom scroll* (jangan membajak scroll jika user sedang membaca bagian atas).
   - Hindari `JSON.parse(JSON.stringify(...))`, full-DOM rebuild, `editorDomToMarkdown()` ganda, atau pengurutan `buildMentionPool` `O(N log N)` di setiap keystroke.
3. **I/O Disk Efisien:**
   - Jangan melakukan full-workspace directory scan berulang (seperti `readFieldSourcesTree` di dalam loop Field atau full scan di handler `practice:*`) maupun pada setiap keystroke autosave `onChange`.

---

## 4. Modularitas, Standar Komentar & Dead Code, & Gerbang Code Review

1. **Batas Ukuran File (Anti God-File):**
   - **Peringatan lunak:** > **600 baris** per file `.js` / `.svelte`.
   - **Batas wajib pecah (hard split):** > **1.000 baris**. Dilarang menambah fitur besar baru ke dalam mega-file eksisting (`WorkspaceGraphView.svelte`, `aiChatService.js`, `NoteWysiwygEditor.svelte`, `FieldRoadmapView.svelte`, `SettingsWindow.svelte`, `acpService.js`, `roadmapService.js`, `practiceService.js`, `AiFieldCreationChat.svelte`, `RoadmapEditorInspector.svelte`, `index.js`, `CodingPracticeWorkspace.svelte`, `AiChatComposer.svelte`, `PracticeHubView.svelte`, `practiceParser.js`) tanpa mengekstrak modul/subkomponen baru yang terisolasi.
2. **Standar Komentar & Kebersihan Kode (Anti Noise & Anti Dead Code):**
   - **Komentar hanya menjelaskan *mengapa*, bukan *apa*:** Hapus komentar yang sekadar mengulang kode secara literal (mis. `// set x ke true`, `finally { // Selesai menyimpan }`, atau catatan riwayat diff `"tanpa indikator Tersimpan"`).
   - **Dilarang keras meninggalkan komentar basi atau kontradiktif:** Periksa dan perbarui komentar setiap kali arsitektur berubah—jangan sisakan referensi `FR-XX-XX`, `NUMERIC VM`, `~~~question`, `notes/<Field>/`, `Sticky Apply Footer`, atau komentar yang bertentangan dengan implementasi aktual (`font monospace` di atas `font-sans`, JSDoc salah tempat).
   - **Hapus Dead Code secara proaktif:** Jangan simpan komponen tak terpakai (`PracticeQuestionCard.svelte`), ekspor/serializer mati (`practiceParser.js` Markdown serializers, `formatMarkdownCodeBlocks`), handler tool tak terdaftar (`start_field_creation`), impor/prop tak terpakai, cabang identik, atau variabel `$state` write-only (`isAppQuitting`, `isLinkedFromCreation`).
3. **Pengujian & Verifikasi Minimum:**
   - Setiap perubahan wajib lulus `npm run build` (tanpa warning chunk conflict baru) dan `npm test`.
   - Tambahkan unit test otomatis (`node --test tests/*.test.mjs`) untuk setiap perbaikan logika kritis: `pathGuard` (termasuk dangling symlink & NTFS ADS), `mathEvaluator`, `yamlLite` (termasuk single-quote & prototype pollution), `practiceParser`/`practiceJson`, `noteLinkResolver`, `graphFilter`/`graphLayout`, `codeFormatter`, `chatComposerUtils`, dan `hotkeys`.
4. **Gerbang Code Review Iteratif:**
   - Gunakan skill khusus proyek ini di [`.agents/skills/code-review/SKILL.md`](../.agents/skills/code-review/SKILL.md) untuk melakukan audit iteratif 5-pass sebelum merge perubahan arsitektur, fitur AI/ACP, parser, atau editor.
   - Setiap penambahan fitur utama atau perubahan arsitektur besar juga wajib memperbarui dokumentasi teknis terkait di [`notebook-app/docs/`](../notebook-app/docs/README.md).

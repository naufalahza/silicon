# Rule 05: Security Hardening, Performance Budgets, Maintainability, & Code Review Gate

> Disusun dari hasil audit kode iteratif menyeluruh pada codebase `src/main/`, `src/preload/`, dan `src/renderer/`. Seluruh aturan di dokumen ini merupakan **invarian rekayasa wajib** untuk setiap perubahan baru maupun refactoring.

## 1. Daftar Periksa Keamanan Non-Negotiable

Setiap PR atau perubahan kode **wajib** memenuhi seluruh invarian berikut sebelum dianggap selesai:

1. **Path Guard Tunggal & Aman di Windows:**
   - Wajib melalui satu modul utilitas path bersama (bukan cek `startsWith` ad-hoc).
   - Wajib memeriksa `path.isAbsolute(rel)` setelah `path.relative(realRoot, realTarget)` untuk memblokir lintas-drive Windows (`D:\` -> `C:\`).
   - Wajib menggunakan `fs.realpath()` + `fs.lstat()` untuk mencegah symlink/NTFS junction escape.
   - Wajib memblokir segmen `.silicon` (case-insensitive + trailing dot `.silicon.`) di seluruh operasi baca/tulis/hapus catatan, file, AI tool, dan ACP.
2. **Protocol Allowlist pada Semua Navigasi & Tautan:**
   - `setWindowOpenHandler`, `will-navigate`, `will-redirect`, `openExternal`, `md.validateLink`, dan `AcpAgentIcon` hanya boleh mengizinkan `http:`/`https:` (atau `#` untuk anchor internal) yang diparse dengan `new URL()`.
   - Tolak `file://`, `smb://`, `ms-msdt:`, `search-ms:`, protocol-relative `//`, dan path relatif yang dapat resolve menjadi `file://` di Electron produksi.
3. **Zero Untrusted Code Evaluation di Main Process:**
   - **Dilarang keras** menggunakan `node:vm`, `eval()`, atau `new Function()` pada output LLM atau input user.
   - Eksekusi kode latihan wajib menyaring `process.env`, mematikan seluruh *process tree* saat timeout (`taskkill /T /F` di Windows, `-pid` di POSIX), dan menyensor test case tersembunyi (`isHidden: true`) dari payload IPC.
4. **Zero Unescaped `innerHTML` & Strict CSP:**
   - Jangan pernah menyisipkan `textContent` atau hasil regex Markdown ke `innerHTML` tanpa `escapeHtml()` / DOM API (`textContent`).
   - Pertahankan `sandbox: true`, `contextIsolation: true`, `nodeIntegration: false`, dan hilangkan `'unsafe-inline'` dari `script-src` pada CSP produksi.
5. **ACP & MCP Hardening:**
   - MCP bridge lokal wajib Bearer token + cek `Host`/`Origin`.
   - ACP installer/spawner wajib `https:`, verifikasi SHA-256, bebas Zip-Slip, containment `resolvedExe`, tanpa `cmd.exe /c` dengan argumen mentah, dan `safeStorage` untuk `customEnv`.

---

## 2. Integritas Data, Konkurensi, & Siklus Hidup

1. **Atomic Writes & Cache Consistency:**
   - Semua file JSON state (`.silicon/settings.json`, `.silicon/roadmaps.json`, `.silicon/session.json`, `threads/index.json`, `installed.json`, `app-settings.json`) wajib ditulis secara atomik (temp file + `rename`) dengan per-file async queue.
   - Setiap mutasi `.silicon/settings.json` wajib melalui `settingsService.js` atau langsung memanggil `invalidateWorkspaceSettingsCache(workspacePath)`.
2. **Svelte 5 Lifecycle & Anti-Leak:**
   - Daftarkan semua listener IPC (`window.api.*.on*`) secara **sinkron di bagian atas `onMount` sebelum `await` pertama** agar fungsi cleanup selalu aktif meski komponen unmount sebelum async selesai.
   - Bersihkan seluruh `setTimeout`, `setInterval`, `ResizeObserver`, `MutationObserver`, dan `window.addEventListener` (`mousemove`/`mouseup`/`keydown`) pada cleanup/`onDestroy`.
3. **Async Race & Draft-Save Safety:**
   - Setiap operasi async pemuatan data (ganti workspace, ganti thread chat, simpan roadmap, evaluasi soal) wajib membawa **request sequence token** (`seq`) dan memverifikasi target aktif masih sama setelah `await`.
   - Setiap debounced save (mis. draft kode coding practice) wajib meng-capture `(targetPath, targetLanguage)` pada saat dijadwalkan dan membatalkan/flush saat target berubah atau komponen di-unmount.
   - Pastikan penutupan jendela menunggu flush perubahan tertunda (atau menggunakan mekanisme sinkronisasi tutup jendela dari Main Process) agar edit terbaru tidak hilang.
4. **Monaco Undo Preservation & Formatter Safety:**
   - Pembaruan teks eksternal pada `MonacoEditor.svelte` (Format / Reset) gunakan `pushUndoStop()` + `executeEdits()` agar `Ctrl+Z` tidak hilang.
   - Formatter kode kustom harus menghormati Rust lifetimes (`'a`), C++14 digit separators (`1'000`), dan blok komentar `/* ... */`, serta mengevict promise cache jika dynamic import gagal.

---

## 3. Anggaran Performa & Ukuran Bundle

1. **Lazy Loading Dependensi Berat:**
   - **Target startup chunk utama (`dist/renderer/assets/App-*.js`):** Jaga tetap ramping (**< 1.5 MB**; hindari kembali membengkak ke >11 MB).
   - Muat `MonacoEditor` / `CodingPracticeWorkspace`, `prettier` plugins, dan tampilan sekunder secara dinamis (`import(...)`) hanya saat tab terkait dibuka.
2. **Reaktivitas Berkecepatan Tinggi (60fps):**
   - Gunakan `$state.raw` untuk array node/edge `d3-force` dan `@xyflow/svelte`.
   - Jangan memasang `<feGaussianBlur>` atau `transition-all` pada ratusan elemen SVG yang diperbarui di setiap tick fisika.
   - Throttle render Markdown saat streaming AI dengan `requestAnimationFrame` dan jangan membajak posisi scroll jika user sedang membaca bagian atas.
   - Hindari `JSON.parse(JSON.stringify(...))` atau rebuild DOM/highlight dokumen penuh di setiap keystroke.
3. **I/O Disk Efisien:**
   - Jangan melakukan full-workspace directory scan + pembacaan seluruh file `.md` setiap kali user mengetik pada mode autosave `onChange`. Perbarui hanya node/file yang berubah.

---

## 4. Modularitas, Batas Ukuran File, & Gerbang Code Review

1. **Batas Ukuran File (Anti God-File):**
   - **Peringatan lunak:** > **600 baris** per file `.js` / `.svelte`.
   - **Batas wajib pecah (hard split):** > **1.000 baris**. Dilarang menambah fitur besar baru ke dalam mega-file eksisting (`aiChatService.js`, `WorkspaceGraphView.svelte`, `NoteWysiwygEditor.svelte`, `FieldRoadmapView.svelte`, `SettingsWindow.svelte`, `acpService.js`, `roadmapService.js`, `practiceService.js`, `index.js`) tanpa mengekstrak modul/subkomponen baru yang terisolasi.
2. **Pengujian & Verifikasi Minimum:**
   - Setiap perubahan wajib lulus `npm run build` tanpa error.
   - Prioritaskan penambahan unit test otomatis (mis. dengan `node --test` atau `vitest`) untuk logika kritis: `pathGuard`, `practiceParser` (terutama round-trip LaTeX `\theta`/`\nabla`), evaluator matematika AST, `codeFormatter`, dan `hotkeys`.
3. **Gerbang Code Review Iteratif:**
   - Gunakan skill khusus proyek ini di [`.agents/skills/code-review/SKILL.md`](../.agents/skills/code-review/SKILL.md) untuk melakukan audit iteratif 5-pass sebelum merge perubahan arsitektur, fitur AI/ACP, parser, atau editor.

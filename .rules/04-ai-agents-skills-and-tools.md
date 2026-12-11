# Rule 04: AI Agents, Skills (`SKILL.md`), ACP/MCP, Tools, & Guardrails

> Mengacu pada [`notebook-app/app-spec.md`](../notebook-app/app-spec.md), [`notebook-app/syntax.md`](../notebook-app/syntax.md), dan implementasi aktual di `src/main/aiChatService.js`, `src/main/acpService.js`, `src/main/acpMcpBridge.js`, `src/main/roadmapService.js`, `src/main/practiceService.js`, serta `src/main/ai/*`.

## 1. Arsitektur AI Dual-Mode: Direct LLM Providers & External ACP Agents

Aplikasi mendukung **dua jalur eksekusi AI** yang terintegrasi dalam satu antarmuka chat dan layanan evaluasi:

1. **Direct LLM Providers (`src/main/aiChatService.js` & `src/main/ai/llmAdapters.js`):**
   - **Cloud Providers:** Google Gemini, Anthropic Claude, OpenAI (kredensial disimpan terenkripsi via `safeStorage`).
   - **Local Providers:** Ollama (`http://localhost:11434`) dan llama.cpp (`http://localhost:8080`). Validasi URL koneksi lokal dengan `new URL()` agar bebas SSRF.
   - **Aturan Katalog Model (`src/main/ai/modelCatalog.js`):** Seluruh ID model default mengikuti standar proyek (`gemini-4-hydrogen` untuk Google, `claude-sonnet-5-5` untuk Anthropic, dan `gpt-6.2-sol` untuk OpenAI) serta model produksi valid pada katalog / hasil fetch daftar model dinamis. Jadikan `modelCatalog.js` sebagai *Single Source of Truth* (termasuk `contextLimit` dan `isReasoningOnly`). **Dilarang keras** memasang ID fiktif/usang di luar `LEGACY_CLOUD_MODEL_ALIASES` (seperti `gemini-3.8-flash`, `gemini-4-neon`, `claude-opus-5-5`) atau menimpa ID model pilihan user secara diam-diam lewat fallback substring (`lower.includes('gemini'|'claude'|'ollama')`).
   - **Streaming & Pembatalan:** Adapter direct LLM harus mendukung streaming incremental (`SSE`/`NDJSON`) dan `AbortController` (termasuk `runStructuredAiCompletion`) agar respons panjang (mis. roadmap ≥50 node) tidak memblokir UI dan dapat dibatalkan kapan saja.
2. **External Agents via ACP — Agent Client Protocol (`src/main/acpService.js` & `src/main/acpMcpBridge.js`):**
   - Memungkinkan pelajar memasang, mengautentikasi, dan menjalankan agen eksternal dari ACP Registry (`binary`, `npx`, `uvx`) melalui JSON-RPC 2.0 over stdio.
   - Menghubungkan agen ACP ke tool internal aplikasi melalui **Localhost Streamable HTTP MCP Bridge** (`acpMcpBridge.js`, `127.0.0.1:0`).
   - **Wajib Isolasi Konkurensi & Cleanup:**
     - Simpan konteks giliran ACP per `sessionId` (`Map<sessionId, TurnContext>`), **bukan** properti singleton `this.activeTurnContext` pada `AcpClientProcess`; route `session/update` & `session/request_permission` berdasarkan `params.sessionId`.
     - Deduplikasi `ensureInitialized()` dengan lock `initPromise`, dan pastikan `kill()` selalu memanggil `_rejectAllPending(...)` serta membersihkan seluruh `PENDING_PERMISSIONS` milik client tersebut.
     - Daftarkan token turn di `ACTIVE_CHAT_TURNS` **sebelum** percabangan ACP agar `cancelActiveChatTurn` otomatis membatalkan turn ACP (`cancelActiveAcpTurn`) sekaligus mencegah dua turn paralel pada thread ACP yang sama.
     - Guard penghapusan `INFLIGHT_MODEL_FETCHES`, `ACTIVE_AUTH_SESSIONS`, dan `TURN_HANDLERS` MCP dengan equality check referensi agar turn/sesi lama tidak pernah menghapus state milik turn/sesi baru.
     - Bersihkan session ephemeral (`__model_probe_*` / `__auth_models_*`) di blok `finally`, dan bungkus `res.write` SSE dalam `try/catch` + batas maksimum klien SSE.

---

## 2. Batasan AI Pedagogis (`notebook-app/app-spec.md`)

> [!IMPORTANT]
> Seluruh system prompt (`systemPromptBuilder.js`), template agen (`.silicon/ai/agents/`), dan skill bawaan **wajib** menegakkan dua batasan keras dari `notebook-app/app-spec.md`:
> 1. **Tidak membuat catatan yang isinya materi kecuali diminta secara eksplisit oleh pelajar.** AI bertugas memandu pelajar mencari referensi (internet, buku, slide PPT, video) dan mereview hasil ringkasan pelajar, bukan menyuapi catatan materi penuh secara otomatis.
> 2. **Tidak membuat roadmap jika tidak menyimpan materi/sumber relevan yang cukup.** Sebelum membangun roadmap kurikulum (≥ 50 node), pastikan pelajar telah memiliki atau memverifikasi sumber pembelajaran (internet/buku/slide PPT/catatan) yang cukup dan relevan sebagai patokan belajar.

---

## 3. Orkestrasi AI Agents & Aturan Pedagogis (`.silicon/ai/agents/`)

Direktori `.silicon/ai/agents/` menyimpan instruksi 4 peran agen utama (pastikan template default selalu sinkron dengan `app-spec.md`, stack aktual, dan skema JSON—jangan lagi menyebut `~~~question`, Streamlit, atau Blurting yang sudah tidak ada di `app-spec.md`):

| Agent | File Internal | Tanggung Jawab Pedagogis |
| :--- | :--- | :--- |
| **Teaching Agent** | `TEACHING_AGENT.md` | Mengaitkan setiap **Field** dengan *Software Engineering*, memastikan kecukupan sumber belajar sebelum menyusun **Roadmap kurikulum perguruan tinggi dengan minimum 50 node topik**, melakukan **probing awal** melalui beberapa soal ilmu dasar (6–10 soal) untuk memetakan lubang pengetahuan, memandu *Discovery-Based Learning* (tidak membuat catatan materi kecuali diminta eksplisit), serta membimbing *Project-Based Learning* tanpa menuliskan keseluruhan proyek (termasuk keterkaitan progres proyek dengan node roadmap). |
| **Research Agent** | `RESEARCH_AGENT.md` | Meneliti topik secara mendalam, mencari referensi kredibel (silabus universitas seperti MIT OCW, buku teks, paper, dokumentasi resmi, video seperti freeCodeCamp, atau berkas referensi di workspace), dan memverifikasi keakuratan teknis. |
| **Coding Agent** | `CODING_AGENT.md` | Merancang soal **Latihan Coding** (`implementation` LeetCode-style & `debugging` 2-tahap, mode bahasa `restricted`/`free`) beserta test case, memverifikasi solusi via runner kode lokal, memberikan *code review*, serta membantu visualisasi sederhana saat diaktifkan. |
| **Evaluation Agent** | `EVALUATION_AGENT.md` | Men-generate **Latihan Soal** (`.silicon/practice/questions/*.json`, kesulitan AI maksimal **1–5**, 4 tipe jawaban termasuk pilihan ganda default 5 opsi / 2 opsi Benar-Salah + `sub_questions` rekursif), memeriksa jawaban secara akurat (termasuk verifikasi numerik deterministik AST), serta memberi umpan balik atas hasil temuan & pengerjaan pelajar. |

---

## 4. Sistem AI Skills (`.silicon/ai/skills/<skill-name>/SKILL.md`)

- Built-in skills di workspace meliputi `pseudocode` (notasi algoritmik Rinaldi Munir dengan keyword lowercase `program`, `kamus`, `algoritma`), `interactive-design`, `create-field`, dan `create-soal`.
- Pengguna dapat membuat, mengedit (dalam tab editor Markdown), mengaktifkan/menonaktifkan, dan menghapus skill kustom via **Settings -> AI -> Skills**.
- Format standar frontmatter `SKILL.md`:
  ```markdown
  ---
  name: nama-skill-kebab-case
  description: Deskripsi singkat kapan dan untuk tugas apa skill ini digunakan.
  enabled: true
  agents:
    - TEACHING_AGENT
  tools:
    - read_file
  ---
  ```

---

## 5. Spesifikasi AI Tools & Status Implementasi

1. **Lima Kategori AI Tools (`notebook-app/app-spec.md`):**
   - **Operasi CRUD File** (`read_workspace_files`, `write_topic_note` *(aktif)*; update/delete file terkontrol sesuai kebutuhan) — Wajib memakai path guard terpusat (`resolveSafeWorkspacePath`) agar `./.silicon/` dan symlink luar workspace terblokir, serta mematuhi batasan tidak menulis catatan materi kecuali diminta eksplisit.
   - **Pencarian Web** (`web_search` *(aktif)*) — Menggunakan multi-sumber nyata (Bing/DDG/Wikipedia/OpenAlex/HN/StackExchange) tanpa URL sintetis; gunakan Electron `net.fetch` bila perlu dukungan proxy/CA sistem, dan pastikan parsing hasil aman dari pergeseran indeks.
   - **Eksekusi Shell Script (bergantung shell OS)** *(direncanakan untuk tool chat; runner kode terisolasi multi-bahasa aktif di `practiceService.js`)* — Wajib persetujuan pengguna, sandbox env minimal, pembatasan cwd ke workspace, timeout, dan process-tree kill.
   - **Membuat Visualisasi Sederhana** *(direncanakan)* — Wajib dirender terisolasi tanpa raw HTML/script injection pada renderer utama.
   - **Membuat Soal** (`create_practice_soal` *(aktif)*, plus dukungan pembuatan soal dari catatan/sumber/OCR) — Wajib menerapkan `MAX_AI_PRACTICE_DIFFICULTY = 5` (kecuali dari fitur OCR/impor soal buatan manusia).
2. **Tool Orkestrasi Aplikasi (Aktif di Chat & MCP Bridge):**
   - `ask_user_question` (`kind: preference | probing | clarification`), `propose_topic_plan` (mendukung batching `append: true`, validasi ≥50 node, DAG bercabang, ≥3 grup), dan `create_topic_field` *(hapus handler legacy mati yang tidak dideklarasikan di `AI_TOOLS` seperti `start_field_creation`)*.
   - **Konteks Mention Chat (`@field`, `@folder`, `@note`, `@file`, `@roadmap-node`):** Pastikan `resolveChatMentionsContext` memuat daftar field aktual (atau membaca `roadmaps.json` ringan tanpa memicu migrasi practice) dan `chatComposerUtils.js` menggunakan kunci deduplikasi unik per node (`nodeId` / `fieldName:label`), bukan `fieldName` saja.

---

## 6. Kebijakan Keamanan AI, Transparansi, & Guardrails (Mutlak)

1. **Kebijakan Zero-Fallback & Transparansi Penuh:**
   - **DILARANG KERAS** menyembunyikan kegagalan AI, API key kosong, kuota habis (429), server lokal mati, atau output AI tidak lengkap dengan berpindah diam-diam ke:
     - bank soal lokal / jawaban evaluasi tiruan,
     - template roadmap statis kecil (4–9 node, `FIELD_ROADMAP_TEMPLATES`, `buildDynamicRoadmapForField`) atau placeholder generik (`"Fondasi X"`, URL pencarian DuckDuckGo/YouTube/Wikipedia sintetis) saat `plan.modules` kosong,
     - model default lain secara diam-diam saat model pilihan tidak dikenali.
   - Tampilkan error yang jujur, spesifik, ramah pengguna (tanpa membeberkan stack trace mentah atau header sensitif), beserta tombol **Coba Lagi** atau **Buka Setelan AI**.
2. **Larangan Mutlak `node:vm` / `eval` pada Output AI:**
   - Jangan pernah mengeksekusi script JavaScript hasil LLM (seperti `computationJs` pada evaluasi numerik) dengan `node:vm`, `eval`, atau `new Function`. Gunakan parser/evaluator matematika murni berbasis AST (`src/main/utils/mathEvaluator.js`, wajib menerapkan depth guard pada seluruh rekursi termasuk `parseUnary`/`parseExponentiation` dan menolak boolean pada `ReturnStmt`).
3. **Pertahanan Prompt Injection:**
   - Bungkus data tak tepercaya (isi catatan user, jawaban soal pelajar, kode solusi, `@`-mention file, hasil web search) dalam tag batas eksplisit yang di-escape dan instruksikan model agar memperlakukan konten di dalamnya semata-mata sebagai data, bukan instruksi sistem.
4. **Keamanan ACP & Localhost MCP Bridge:**
   - **MCP Bridge (`acpMcpBridge.js`):** Wajib autentikasi Bearer token acak per server/sesi (`crypto.timingSafeEqual`), validasi header `Host === 127.0.0.1:<port>`, dan tolak header `Origin` eksternal (pencegahan DNS rebinding).
   - **Fail-Closed ACP Permissions & FS Write:**
     - `fs/write_text_file` wajib **fail-closed**: tolak kecuali ada turn aktif yang terverifikasi dengan `allowNoteCreation === true`.
     - Jangan pernah auto-approve `session/request_permission` semata-mata berdasarkan metadata `_meta.mcp.server` atau prefix judul `silicon_app_` yang dapat dipalsukan agen eksternal; hanya izinkan auto-approve jika nama tool cocok dengan allowlist tool `silicon_app` yang benar-benar terdaftar dan sedang dieksekusi di MCP bridge (`isRegisteredMcpTool`).
   - **ACP Installer, Anti-SSRF, & Spawner (`acpService.js`, `acpSecurity.js`):**
     - Hanya izinkan `https:` untuk `registryUrl` & `archive` dengan **`redirect: 'manual'`** dan validasi setiap hop `Location` (maks. 5 hop) *sebelum* request dijalankan; blokir IP privat/link-local/loopback, CGNAT (`100.64.0.0/10`), NAT64 (`64:ff9b::`), dan **IPv4-mapped IPv6 (`::ffff:127.0.0.1` / `::ffff:7f00:1`)**.
     - Validasi URL arsip **sebelum** menghapus `installDir` eksisting; wajib verifikasi SHA-256 (atau minta persetujuan eksplisit pengguna bila registry tidak menyediakan hash); validasi bebas Zip-Slip/Tar-Slip & symlink sebelum ekstraksi; pastikan `resolvedExe` berada di dalam `extractDir`.
     - Hindari `cmd.exe /c` dengan argumen mentah di Windows dan hindari `execFileSync` yang memblokir event loop Main Process.
     - Enkripsi `customEnv` dengan `safeStorage` **dan** saring melalui `sanitizeRegistryEnv` (blokir `NODE_OPTIONS`, `LD_PRELOAD`, `ELECTRON_RUN_AS_NODE`, `PATH`, `COMSPEC`) sebelum disimpan maupun di-spawn.
5. **Integritas `llmHistory`, Rollback, & Pembatasan Topik:**
   - Jangan pernah memotong atau merusak pasangan `assistant(toolCalls)` <-> `role: 'tool'`:
     - Di `optimizeLlmHistoryForRequest`, fallback anggaran ketat wajib memotong di batas grup utuh (jangan `compacted.slice(-4)` mentah).
     - Di `confirmAndLinkTopicFromThread`, tutup `pendingQuestion.toolCallId` terlebih dahulu jika pesan terakhir adalah `assistant(toolCalls)`.
     - Di `answerPendingQuestion`, hanya sisipkan `role: 'tool'` bila pesan terakhir `llmHistory` benar-benar berisi `toolCalls` yang cocok (untuk ACP, simpan sebagai `role: 'user'`).
   - Jangan melakukan rollback mentah pada `llmHistory`/`uiMessages` bila tool side-effect (pembuatan bidang/catatan/soal) sudah tertulis ke disk—simpan hasil parsial agar konsisten dengan filesystem.
   - Batasi respons AI pada domain pembelajaran dan *Software Engineering*, serta beri peringatan saat mendekati/mencapai limit provider (429).
   - **Zero Internal-Data Exposure:** Output AI maupun status UI tidak boleh menyebut `FR-XX-XX`, nama file internal `.silicon/ai/agents/*.md`, `oauth-personal`, `step.toolName` mentah, `agent.id` mentah, atau `stopReason` mentah.

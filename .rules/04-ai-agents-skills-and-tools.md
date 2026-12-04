# Rule 04: AI Agents, Skills (`SKILL.md`), ACP/MCP, Tools, & Guardrails

> Mengacu pada [`notebook-app/app-spec.md`](../notebook-app/app-spec.md), [`notebook-app/syntax.md`](../notebook-app/syntax.md), dan implementasi aktual di `src/main/aiChatService.js`, `src/main/acpService.js`, `src/main/acpMcpBridge.js`, `src/main/roadmapService.js`, serta `src/main/practiceService.js`.

## 1. Arsitektur AI Dual-Mode: Direct LLM Providers & External ACP Agents

Aplikasi mendukung **dua jalur eksekusi AI** yang terintegrasi dalam satu antarmuka chat dan layanan evaluasi:

1. **Direct LLM Providers (`src/main/aiChatService.js`):**
   - **Cloud Providers:** Google Gemini, Anthropic Claude, OpenAI (kredensial disimpan terenkripsi via `safeStorage`).
   - **Local Providers:** Ollama (`http://localhost:11434`) dan llama.cpp (`http://localhost:8080`).
   - **Aturan Katalog Model:** Seluruh ID model default mengikuti standar proyek (`gemini-4-hydrogen` untuk Google, `claude-sonnet-5-5` untuk Anthropic, dan `gpt-6.2-sol` untuk OpenAI) atau model produksi yang valid pada API provider / hasil fetch daftar model dinamis. **Dilarang keras** memasang ID model fiktif/usang seperti `gemini-3.8-flash` atau menimpa ID model eksplisit pilihan user dengan alias substring.
   - **Streaming & Pembatalan:** Adapter direct LLM harus mendukung streaming incremental (`SSE`/`NDJSON`) dan `AbortController` agar respons panjang (mis. roadmap ≥50 node) tidak memblokir UI dan dapat dibatalkan kapan saja.
2. **External Agents via ACP — Agent Client Protocol (`src/main/acpService.js` & `src/main/acpMcpBridge.js`):**
   - Memungkinkan pelajar memasang, mengautentikasi, dan menjalankan agen eksternal dari ACP Registry (`binary`, `npx`, `uvx`) melalui JSON-RPC 2.0 over stdio.
   - Menghubungkan agen ACP ke tool internal aplikasi melalui **Localhost Streamable HTTP MCP Bridge** (`acpMcpBridge.js`, `127.0.0.1:0`).
   - **Wajib Isolasi Konkurensi:** Simpan konteks giliran ACP per `sessionId` (`Map<sessionId, TurnContext>`), bukan properti singleton `this.activeTurnContext` pada `AcpClientProcess`. Deduplikasi `ensureInitialized()` dengan lock `initPromise`, dan hubungkan `cancelActiveChatTurn` agar turut membatalkan turn ACP (`cancelActiveAcpTurn`).

---

## 2. Orkestrasi AI Agents & Aturan Pedagogis (`.silicon/ai/agents/`)

Direktori `.silicon/ai/agents/` menyimpan instruksi 4 peran agen utama:

| Agent | File Internal | Tanggung Jawab Pedagogis |
| :--- | :--- | :--- |
| **Teaching Agent** | `TEACHING_AGENT.md` | Mengaitkan setiap **Field** dengan *Software Engineering* (termasuk jalur karir seperti *Backend Engineer*, *DevOps*, *Quantitative Developer*, *AI Engineer*), menyusun **Roadmap kurikulum perguruan tinggi dengan minimum 50 node topik**, melakukan **probing awal 6–10 soal dasar**, memandu *Discovery-Based Learning* (tidak menyuapi materi penuh—arahkan ke sumber bacaan/video agar pelajar meringkas sendiri), serta membimbing *Project-Based Learning* tanpa membuat keseluruhan proyek. |
| **Research Agent** | `RESEARCH_AGENT.md` | Meneliti topik secara mendalam, mencari referensi kredibel (silabus universitas, buku teks, paper, dokumentasi resmi, video, atau berkas referensi di workspace), dan memverifikasi keakuratan teknis. |
| **Coding Agent** | `CODING_AGENT.md` | Merancang soal **Latihan Coding** (`implementation` LeetCode-style & `debugging` 2-tahap) beserta test case, memverifikasi solusi via runner kode lokal, memberikan *code review*, dan membangun demo **Streamlit** bila diaktifkan. |
| **Evaluation Agent** | `EVALUATION_AGENT.md` | Men-generate **Latihan Soal** (`.silicon/practice/questions/*.json`, kesulitan AI maksimal **1–5**, 4 tipe jawaban + MC 5 opsi A–E + `sub_questions` rekursif), memeriksa jawaban secara akurat, menilai sesi **Blurting**, dan memperbarui performa pelajar. |

---

## 3. Sistem AI Skills (`.silicon/ai/skills/<skill-name>/SKILL.md`)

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

## 4. Spesifikasi AI Tools & Status Implementasi

1. **Lima AI Tools Inti (`notebook-app/app-spec.md`):**
   - `read_file` / `read_workspace_files` *(aktif)* — Wajib memakai path guard terpusat (`resolveSafeWorkspacePath`) agar `./.silicon/` dan symlink luar workspace terblokir.
   - `write_file` / `write_topic_note` / `create_topic_field` / `create_practice_soal` *(aktif)* — Wajib memakai path guard terpusat dan validasi skema.
   - `web_search` *(aktif)* — Gunakan Electron `net.fetch` agar mendukung proxy/CA sistem, dan parsing hasil scraper secara aman (jangan pasangkan array link & snippet berdasarkan indeks terpisah yang bisa bergeser).
   - `execute_terminal_script` *(direncanakan untuk tool chat; runner kode terisolasi aktif di `practiceService.js`)*
   - `create_streamlit_app` *(direncanakan)*
2. **Tool Orkestrasi Aplikasi (Aktif di Chat & MCP Bridge):**
   - `ask_user_question`, `propose_topic_plan`, `start_field_creation`.

---

## 5. Kebijakan Keamanan AI, Transparansi, & Guardrails (Mutlak)

1. **Kebijakan Zero-Fallback & Transparansi Penuh:**
   - **DILARANG KERAS** menyembunyikan kegagalan AI, API key kosong, kuota habis (429), server lokal mati, atau output AI tidak lengkap dengan berpindah diam-diam ke:
     - bank soal lokal / jawaban evaluasi tiruan,
     - template roadmap statis kecil (4–9 node) atau placeholder generik (`"Fondasi X"`, URL pencarian DuckDuckGo/YouTube sintetis) saat `plan.modules` kosong,
     - model default lain secara diam-diam saat model pilihan tidak dikenali.
   - Tampilkan error yang jujur, spesifik, ramah pengguna (tanpa membeberkan stack trace mentah atau header sensitif), beserta tombol **Coba Lagi** atau **Buka Setelan AI**.
2. **Larangan Mutlak `node:vm` / `eval` pada Output AI:**
   - Jangan pernah mengeksekusi script JavaScript hasil LLM (seperti `computationJs` pada evaluasi numerik) dengan `node:vm`, `eval`, atau `new Function`. Gunakan parser/evaluator matematika murni berbasis AST (hanya literal angka, operator aritmetika, dan fungsi `Math` terbatas tanpa akses properti/prototype).
3. **Pertahanan Prompt Injection:**
   - Bungkus data tak tepercaya (isi catatan user, jawaban soal pelajar, kode solusi, `@`-mention file, hasil web search) dalam tag batas eksplisit yang di-escape dan instruksikan model agar memperlakukan konten di dalamnya semata-mata sebagai data, bukan instruksi sistem.
4. **Keamanan ACP & Localhost MCP Bridge:**
   - **MCP Bridge (`acpMcpBridge.js`):** Wajib autentikasi Bearer token acak per server/sesi (`crypto.timingSafeEqual`), validasi header `Host === 127.0.0.1:<port>`, dan tolak header `Origin` eksternal (pencegahan DNS rebinding). Jangan pernah auto-approve permission berbasis kecocokan prefix string longgar tanpa verifikasi sesi/token.
   - **ACP Installer & Spawner (`acpService.js`):** Hanya izinkan `https:` untuk `registryUrl` & `archive` (blokir IP privat/link-local/loopback dan `file://`), wajib verifikasi SHA-256 (atau minta persetujuan eksplisit pengguna), validasi bebas Zip-Slip/Tar-Slip sebelum ekstraksi, pastikan `resolvedExe` berada di dalam `extractDir`, hindari `cmd.exe /c` dengan argumen mentah di Windows, blokir env loader berbahaya (`NODE_OPTIONS`, `LD_PRELOAD`, `ELECTRON_RUN_AS_NODE`), dan enkripsi `customEnv` menggunakan `safeStorage`.
5. **Integritas History & Pembatasan Topik:**
   - Saat memadatkan riwayat percakapan (`optimizeLlmHistoryForRequest`), jangan pernah memotong di tengah pasangan `assistant(toolCalls)` dan `role: 'tool'` agar provider tidak menolak permintaan dengan HTTP 400.
   - Batasi respons AI pada domain pembelajaran dan *Software Engineering*, serta beri peringatan saat mendekati/mencapai limit provider (429).
   - **Zero Internal-Data Exposure:** Output AI maupun status UI tidak boleh menyebut `FR-XX-XX`, nama file internal `.silicon/ai/agents/*.md`, atau ID internal mentah.

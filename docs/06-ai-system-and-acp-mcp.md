> [← 05 — Practice Hub](./05-practice-hub.md) · **06 — Sistem AI, ACP, & MCP** · [Indeks Dokumentasi →](./README.md)

# 06 — Sistem AI: External ACP Agents, MCP Bridge, Skills, & CLI Tools

Dokumen ini menjelaskan arsitektur AI **Silicon** yang sepenuhnya berbasis **External ACP Agents (*Agent Client Protocol*)** dan **Localhost Streamable HTTP MCP Bridge**, dilengkapi sistem modular **`SKILL.md`**, 7 AI Tools terotorisasi, **Jurnal Rollback Transaksional** saat pembatalan giliran, pertahanan keamanan installer ACP anti-SSRF, serta layanan deteksi **CLI Tools** lokal.

---

## Ringkasan untuk Pengguna

- **Bawa Agen AI Pilihan Anda:** Pasang agen AI eksternal langsung dari **ACP Registry** (format `binary`, `npx`, atau `uvx`) di tab *Setelan → AI → Agen Eksternal*, login OAuth bila diperlukan, lalu pilih model langsung dari katalog akun agen tersebut.
- **Konteks Cerdas dengan `@mention` & `/skill`:** Gunakan `@` di kotak chat untuk menyertakan catatan, folder, file, Field, atau node Roadmap tertentu sebagai konteks, dan ketik `/` untuk mengaktifkan skill seperti `/learn`, `/create-soal`, atau `/pseudocode`.
- **Aman & Dapat Dibatalkan Bersih:** Setiap aksi penulisan agen dikontrol izinnya (*fail-closed*) dan dicatat oleh **Jurnal Rollback**. Jika Anda menekan **Berhenti** di tengah giliran AI, perubahan berkas yang belum selesai di workspace otomatis dikembalikan ke kondisi semula.

---

## 1. Arsitektur Eksekusi AI: ACP (stdio) + Localhost MCP Bridge

Seluruh inferensi AI di Silicon berjalan melalui agen eksternal yang dikelola oleh `src/main/acp/` (`acpClientProcess.js`, `acpClientHandlers.js`, `acpAgentStore.js`, `acpInstaller.js`) dan dihubungkan ke domain aplikasi melalui server HTTP MCP lokal (`src/main/acpMcpBridge.js`):

```mermaid
sequenceDiagram
  participant UI as Renderer (AiFieldCreationChat)
  participant Chat as Main (aiChatService + aiTurnRunner)
  participant Journal as turnRollbackJournal.js
  participant MCP as Localhost MCP Bridge (127.0.0.1:0)
  participant ACP as External ACP Agent (stdio JSON-RPC 2.0)

  UI->>Chat: ai:send-message (prompt, @mentions, /skills)
  Chat->>Journal: createTurnRollbackJournal(workspacePath)
  Chat->>MCP: registerMcpTurnHandler(threadId, activeTools)
  Chat->>ACP: session/prompt (JSON-RPC stdio + Bearer MCP URL)
  loop Interaksi Agen & Tool
    ACP->>MCP: POST /mcp/:threadId (Bearer + Host/Origin check)
    MCP->>Journal: recordBeforeWrite() sebelum mutasi file
    MCP->>Chat: Eksekusi tool silicon_app (pathGuard + Zero-Fallback)
    MCP-->>ACP: Tool Result JSON
    ACP-->>Chat: session/update (streaming text/thinking) atau session/request_permission
    Chat-->>UI: ai:chat-progress / acp:permission-request
  end
  alt Giliran selesai normal
    Chat->>MCP: unregisterMcpTurnHandler(threadId, ref)
    Chat-->>UI: Simpan thread (.silicon/ai/threads/) & selesai
  else Pengguna menekan Berhenti (cancelTurn)
    Chat->>ACP: session/cancel
    Chat->>Journal: rollback() -> kembalikan snapshot file & hapus file baru
    Chat->>MCP: unregisterMcpTurnHandler(threadId, ref)
    Chat-->>UI: Status dibatalkan bersih
  end
```

---

## 2. Orkestrasi Skills, 7 AI Tools, & Batasan AI

### Batasan Pedagogis AI (`app-spec.md` & `src/main/ai/systemPromptBuilder.js`)
1. **Tidak membuat catatan yang isinya materi kecuali diminta secara eksplisit.** AI berperan sebagai pemandu *Discovery-Based Learning* dan reviewer ringkasan pelajar.
2. **Tidak membuat roadmap apabila sumber/materi relevan belum mencukupi.** AI wajib memeriksa kecukupan sumber belajar sebelum menyusun roadmap ≥ 50 node.

### Sistem Skills (`.silicon/ai/skills/<slug>/SKILL.md`)
- **3 Built-in Skills** (`src/main/ai/builtInSkills.js`, dilindungi dari penghapusan dan dapat di-reset ke bawaan via `settings:reset-skill`):
  1. **`pseudocode`** — Pembuatan & konversi pseudocode menggunakan notasi algoritmik Rinaldi Munir (`program`, `kamus`, `algoritma`).
  2. **`learn`** *(alias legacy `create-field`)* — Memandu pembuatan Field & Roadmap DAG ≥ 50 node dengan probing awal yang variatif.
  3. **`create-soal`** — Perancangan Latihan Soal & Latihan Coding JSON v1 dengan batas kesulitan AI ketat `1–5`.
- Pengguna dapat membuat, mengedit di tab editor Markdown, mengaktifkan/menonaktifkan, dan menghapus skill kustom di **Setelan → AI → Skills**.

### 7 AI Tools Terdaftar (`src/main/ai/toolCatalog.js` & MCP `silicon_app`)

| # | Nama Tool | Tanggung Jawab & Batasan Keamanan |
| :-: | :--- | :--- |
| 1 | `web_search` | Pencarian web nyata multi-sumber (Bing, DuckDuckGo HTML/Lite, Wikipedia EN/ID, OpenAlex, Hacker News Algolia, StackExchange) tanpa URL sintetis. |
| 2 | `read_workspace_files` | Membaca daftar dan isi berkas workspace lewat `pathGuard` (memblokir `.silicon/` dan symlink eksternal). |
| 3 | `ask_user_question` | Mengajukan 1 kartu pertanyaan interaktif (`preference` / `probing` / `clarification`) per giliran dan menjeda eksekusi sampai pelajar menjawab. |
| 4 | `propose_topic_plan` | Mengusulkan rancangan roadmap DAG secara inkremental (`append: true`), memvalidasi ≥ 50 node, ≥ 3 grup, 70% coverage, dan DAG bercabang. |
| 5 | `create_topic_field` | Menyimpan Field & roadmap tervalidasi ke Perpustakaan tanpa otomatis membuat catatan `.md`. |
| 6 | `write_topic_note` | Menulis catatan Markdown di workspace lewat `pathGuard` (hanya bila diminta secara eksplisit). |
| 7 | `create_practice_soal` | Membuat Latihan Soal/Coding JSON v1 terstruktur dengan `difficulty` dipaksa pada rentang `1–5`. |

---

## 3. Persistensi Thread, Memori Konteks, & Jurnal Rollback

- **Penyimpanan Thread (`src/main/ai/threadStorage.js`):** `.silicon/ai/threads/index.json` + `<threadId>.json` dengan `withFileLock` + `writeJsonAtomic`.
- **Optimasi Riwayat (`chatHistoryUtils.js`):** Anggaran `72k` karakter yang menjaga pasangan `assistant(toolCalls)` ↔ `role: 'tool'` selalu utuh agar tidak pernah menjadi *dangling tool call*.
- **Konteks `@mention` (`mentionContext.js`):** Mendukung `@field`, `@folder`, `@note`, `@file`, dan `@roadmap-node` dengan anggaran `12k` karakter serta deduplikasi terhadap riwayat sebelumnya.
- **Zero-Fallback Transparency:** Kegagalan koneksi agen, otentikasi kedaluwarsa (`ACP_AUTH_REQUIRED`), timeout, atau output invalid tidak pernah diganti diam-diam dengan respons/soal tiruan—selalu ditampilkan jujur dengan tombol pemulihan (*Coba Lagi*, *Buka Setelan AI*, atau *Login*).

### State Machine Jurnal Rollback (`src/main/utils/turnRollbackJournal.js`)
Setiap giliran AI yang menulis ke workspace mencatat snapshot byte asli sebelum penulisan pertama agar pembatalan giliran selalu bersih:

```mermaid
stateDiagram-v2
  [*] --> Idle : "createTurnRollbackJournal()"
  Idle --> Recording : "recordBeforeWrite(targetPath) -> simpan buffer asli / tandai baru"
  Recording --> Recording : "Mutasi tambahan dalam giliran yang sama"
  Recording --> Committed : "Giliran selesai sukses -> buang snapshot"
  Recording --> RollingBack : "Pengguna klik Berhenti / fatal error"
  RollingBack --> RolledBack : "Pulihkan file lama + hapus file/folder baru yang dibuat"
  Committed --> [*]
  RolledBack --> [*]
```

---

## 4. Runtime ACP, Localhost MCP Bridge, & Keamanan Installer

### Pool Proses ACP (`src/main/acp/acpClientProcess.js`)
- Komunikasi JSON-RPC 2.0 over stdio (`shell: false`), di-pool berdasarkan `${agentId}::${resolve(workspacePath)}`.
- Memakai lock `initPromise` dan **`activeTurns: Map<sessionId, TurnContext>`** sehingga banyak sesi tidak pernah saling menimpa.
- Mendukung `initialize`, `authenticate` (OAuth), `logout`, `session/new`, `session/load`, `session/set_model`, `session/set_config_option`, `session/prompt`, `session/cancel`, dan streaming `session/update`.
- Metadata & `customEnvEncrypted` (terenkripsi `safeStorage`) disimpan di `userData/acp/installed.json` (`mode: 0o600`).

### Localhost Streamable HTTP MCP Bridge (`src/main/acpMcpBridge.js`)
Server HTTP lokal pada **`127.0.0.1:0`** (nama server `silicon_app`, protokol `2025-11-25`) mengekspos endpoint `/mcp/:threadId` (`POST` JSON-RPC `initialize`/`ping`/`tools/list`/`tools/call`, `GET` SSE, `DELETE` 204) dengan 4 lapis pengamanan:
1. Menolak header `Origin` non-kosong (`403`, anti DNS rebinding).
2. Memverifikasi `Host === 127.0.0.1:<port>` (`403`).
3. Memverifikasi `Authorization: Bearer <token>` (32-byte random hex per proses) memakai `crypto.timingSafeEqual` (`401`).
4. Batas body `2 MB` (`413`) dan maks. `32` klien SSE aktif (`503`), dengan pelepasan handler berbasis equality check referensi.

### Pipeline Keamanan Installer ACP (`src/main/acp/acpInstaller.js` & `src/main/utils/acpSecurity.js`)

```mermaid
flowchart TD
  Start["Request Install Agen dari ACP Registry (binary / npx / uvx)"] --> UrlCheck["Validasi URL: wajib https: + redirect: 'manual' (maks. 5 hop)"]
  UrlCheck --> DnsCheck["Anti-SSRF DNS Lookup tiap hop\n(Blokir loopback, private, CGNAT, link-local, ULA, NAT64, ::ffff:)"]
  DnsCheck --> Hash["Verifikasi Checksum SHA-256"]
  Hash --> Archive["Inspeksi Arsip (inspectArchiveBeforeExtract)\nAnti Zip-Slip / Tar-Slip & Tolak Symlink"]
  Archive --> Contain["Containment Binary (resolveSafeSubpath)\ndi userData/acp/agents/<id>/<version>/"]
  Contain --> Env["Sanitasi Environment (sanitizeRegistryEnv)\nBlokir 28 env berbahaya (NODE_OPTIONS, ELECTRON_RUN_AS_NODE, LD_PRELOAD, PATH)"]
  Env --> Ready["Agen Siap Dijalankan (shell: false, tanpa cmd.exe /c)"]
```

- **Fail-Closed Bidirectional Handlers (`acpClientHandlers.js`):**
  - `fs/read_text_file` & `fs/write_text_file` melewati `resolveSafeWorkspacePath`; penulisan **ditolak** kecuali giliran aktif memiliki `allowNoteCreation === true` dan selalu ditulis atomik.
  - `session/request_permission` hanya meng-auto-approve tool `silicon_app` yang benar-benar terdaftar di `isRegisteredMcpTool(threadId, name)`; permintaan lain menampilkan dialog persetujuan interaktif ke pengguna (`role="alertdialog"`) atau gagal tertutup (`cancelled`).

---

## 5. Deteksi & Manajemen CLI Tools Lokal (`src/main/cliToolService.js`)

Untuk mendukung Latihan Coding multi-bahasa serta agen ACP berbasis `npx`/`uvx`, Silicon menyediakan layanan deteksi dan konfigurasi CLI Tools (`Setelan → Bahasa & CLI`, `CliToolsSettingsSection.svelte`):
- Mendeteksi secara paralel (konkurensi 6, timeout probe `3000ms`, output cap `16 KB`) runtime dan compiler lokal (`python`, `node`, `npm`, `npx`, `uvx`, `tsc`, `g++`, `gcc`, `go`, `javac`/`java`, `rustc`, dll.) menggunakan `shell: false` dan `PROBE_ENV_ALLOWLIST`.
- Memungkinkan pengguna memilih path executable kustom (`system:pick-cli-executable`) dan mengujinya langsung (`system:probe-cli-command`).
- Pada timeout probe, seluruh pohon proses anak dibersihkan via `taskkill /T /F` (Windows) atau `-pid` (POSIX).

---

## 6. Antarmuka Chat, Composer, & ACP Registry

| Komponen UI | Fungsi Utama |
| :--- | :--- |
| **`AiFieldCreationChat.svelte`** | Mendaftarkan `ai.onProgress`, `acp.onPermissionRequest`, dan `acp.onAuthProgress` secara sinkron di `onMount`; menampilkan langkah aktivitas ramah pengguna (`FRIENDLY_TOOL_LABELS`), panel *Proses Berpikir* kolapsibel, kartu probing/klarifikasi interaktif, banner konfirmasi Rencana Bidang & Practice, serta dialog persetujuan izin ACP. |
| **`AiChatComposer.svelte`** & `chatComposerUtils.js` | Editor `contenteditable` dengan chip atomik `@mention` & `/skill`, 120-step undo/redo, ranking cerdas 5 kategori entitas (`field`, `folder`, `note`, `file`, `roadmap-node`), serta pemilih agen, meter konteks token, model, dan *thinking level*. |
| **`AcpRegistryView.svelte`** & `ExternalAgentsSettingsSection.svelte` | Katalog pemasangan agen ACP (progress download/verifikasi/ekstraksi + batal/update/uninstall) dan manajemen agen terpasang (enable/disable, login/logout OAuth, uji koneksi, fetch model akun, dan editor `customEnv` terenkripsi). |

---

> [← 05 — Practice Hub](./05-practice-hub.md) · [Indeks Dokumentasi](./README.md)

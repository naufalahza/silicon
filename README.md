<p align="center">
  <img src="./resources/icon.png" alt="Silicon Logo" width="96" height="96" />
</p>

<h1 align="center">Silicon</h1>

<p align="center">
  <strong>Local-First, AI-Integrated Software Engineering Learning Environment</strong>
</p>

<p align="center">
  Aplikasi desktop lintas platform untuk membangun pemahaman mendalam di berbagai bidang <em>Software Engineering</em> melalui <strong>Discovery-Based Learning</strong>, <strong>Interactive Knowledge Graph</strong>, <strong>Roadmap Kurikulum DAG</strong>, dan <strong>Practice Hub</strong> berbasis <strong>External ACP Agents &amp; MCP</strong>.
</p>

---

## Daftar Isi

- [Mengapa Silicon?](#mengapa-silicon)
- [Alur Pembelajaran (*Discovery-Based Learning*)](#alur-pembelajaran-discovery-based-learning)
- [Fitur Utama](#fitur-utama)
- [Arsitektur Tingkat Tinggi](#arsitektur-tingkat-tinggi)
- [Mulai Cepat (*Quick Start*)](#mulai-cepat-quick-start)
- [Struktur Workspace Lokal](#struktur-workspace-lokal)
- [Tech Stack & Struktur Repositori](#tech-stack--struktur-repositori)
- [Keamanan & Transparansi AI](#keamanan--transparansi-ai)
- [Dokumentasi Teknis](#dokumentasi-teknis)
- [Roadmap Pengembangan](#roadmap-pengembangan)
- [Credits & Inspirasi](#credits--inspirasi)

---

## Mengapa Silicon?

Sebagian besar platform belajar dan asisten AI modern cenderung **menyuapi materi jadi**, sehingga pelajar pasif membaca tanpa benar-benar menguji pemahaman atau menelusuri sumber primer. **Silicon** dirancang dengan pendekatan sebaliknya—menggabungkan prinsip *local-first knowledge management* ala **Obsidian**, kecepatan dan kejelasan tata letak **Zed**, serta kelengkapan ruang kerja rekayasa **JetBrains IDE**:

- **Local-First & Bebas Vendor Lock-In:** Seluruh catatan Anda adalah berkas Markdown biasa (`.md`) dan aset lokal di folder pilihan Anda sendiri. Metadata internal terisolasi rapi di `.silicon/`.
- **AI sebagai Mentor Kurikulum, Bukan Mesin Jawaban:** AI memetakan lubang pengetahuan Anda (*probing*), menyusun peta kurikulum standar perguruan tinggi (**≥ 50 topik**), dan mengevaluasi latihan Anda—bukan menuliskan catatan materi mentah tanpa diminta.
- **Zero-Fallback Transparency:** Jika agen AI gagal terhubung, otentikasi belum selesai, atau output tidak valid, Silicon melaporkan masalah secara jujur beserta aksi pemulihan. Tidak ada bank soal palsu atau roadmap template mini diam-diam.

---

## Alur Pembelajaran (*Discovery-Based Learning*)

Diagram berikut menggambarkan siklus belajar menyeluruh di dalam Silicon, mulai dari menyiapkan sumber hingga melacak pertumbuhan pemahaman di **Graf Pemahaman**:

```mermaid
flowchart TD
  Start["1. Buat / Buka Workspace Lokal"] --> Sources["2. Kumpulkan Sumber Belajar\n(Buku, Slide PPT, PDF, Referensi Web)"]
  Sources --> Probing["3. Probing Pemahaman Awal\n(6-10 Soal Diagnostik via AI)"]
  Probing --> Roadmap["4. Susun & Validasi Roadmap DAG\n(Minimum 50 Topik + Prasyarat Berarah)"]
  Roadmap --> Study["5. Eksplorasi Mandiri & Catatan Markdown\n(WYSIWYG / Source / Read + KaTeX + Mermaid)"]
  Study --> Practice["6. Uji Pemahaman di Practice Hub\n(Latihan Soal Rekursif & Latihan Coding)"]
  Practice --> Graph["7. Pantau Graf Pemahaman (d3-force)\n(Ukuran Node & Cincin Progres Tumbuh Dinamis)"]
  Graph -->|"Identifikasi Topik Lanjutan / Gap"| Study
```

> [!IMPORTANT]
> **Dua Batasan Pedagogis AI di Silicon:**
> 1. AI **tidak membuat catatan berisi materi** kecuali pelajar memintanya secara eksplisit.
> 2. AI **tidak menyusun roadmap** apabila materi atau sumber belajar yang relevan belum mencukupi.

---

## Fitur Utama

### 1. Workspace Lokal & Graf Pemahaman (`d3-force`)
- Organisasi folder catatan dan aset (`.md`, PDF, slide, gambar, JSON, dll.) sepenuhnya bebas dikelola oleh pelajar.
- **Graf Pemahaman (*Knowledge Graph*)** memvisualisasikan seluruh topik Roadmap beserta jalur prasyarat berarah lintas Field.
- Ukuran node dan cincin progres tumbuh secara dinamis mengikuti kemajuan belajar (catatan terkait, referensi selesai, dan latihan selesai), dilengkapi mode warna (`Kelompok` / `Status Progres` / `Tingkat`), filter boolean rekursif, elips klaster PCA, serta klik-untuk-fokus langsung ke node Roadmap.

### 2. Editor Catatan Markdown Multi-Mode
- Empat mode penyuntingan: **Visual (WYSIWYG)**, **Source** (sintaks berwarna), **Raw**, dan **Read**.
- Mendukung **Properti Frontmatter** bergaya Obsidian, **Wikilinks (`[[...]]`)** dengan resolusi 6-tingkat, **Embeds (`![[...]]`)**, **Footnotes**, **KaTeX** (inline & display), **Mermaid (`pele`)**, *Slash Command Palette* (`/`), serta *Syntax Highlighting* termasuk grammar khusus **Pseudocode (Rinaldi Munir)**.

### 3. Field, Perpustakaan, & Interactive Roadmap DAG (`@xyflow/svelte`)
- **Field** (setara mata kuliah perguruan tinggi) disimpan di **Perpustakaan** dengan peta kurikulum DAG ber-layout Sugiyama dua tingkat.
- Mendukung **Mode Baca** (inspeksi detail, prasyarat, referensi, catatan, dan latihan) serta **Mode Edit** (drag, resize grup otomatis, hubungkan prasyarat, dan auto-layout).

### 4. Practice Hub (Latihan Soal & Latihan Coding)
- **Latihan Soal (JSON v1):** Mendukung gaya *to-the-point* dan *long-form*, pohon **`sub_questions` multi-lapis rekursif**, ruang proses pengerjaan, serta **4 tipe jawaban** (*Pilihan Ganda* default 5 opsi `A`–`E` atau 2 opsi Benar/Salah, *Isian Bilangan* dengan evaluator matematika AST aman, *Isian Singkat*, dan *Teks Markdown*).
- **Latihan Coding:** Menggunakan **Monaco Editor** dengan 8 bahasa kanonis (`Python`, `JavaScript`, `TypeScript`, `C++`, `C`, `Go`, `Java`, `Rust`), mode **Implementasi** (*LeetCode-style*) dan **Debugging 2-tahap** (identifikasi akar bug -> perbaiki kode), mode bahasa *restricted* atau *free*, serta test runner lokal terisolasi.
- **Skala Kesulitan `1–10`:** Pembuatan soal oleh AI dibatasi ketat pada tingkat **`1–5`** (elementer hingga persiapan ujian Sarjana); tingkat **`6–10`** (hingga setara olimpiade internasional) khusus berasal dari impor soal manusia atau **OCR teks soal**.

### 5. Ekosistem AI: External ACP Agents, MCP Bridge, & Skills
- Seluruh inferensi AI berjalan melalui **External ACP Agents** (*Agent Client Protocol* over JSON-RPC 2.0 stdio) yang dipasang dari ACP Registry (`binary`, `npx`, `uvx`).
- Aplikasi mengekspos **Localhost Streamable HTTP MCP Bridge** (`127.0.0.1`, server `silicon_app`) sehingga agen eksternal dapat mengakses 7 tool terotorisasi secara aman.
- Mendukung sistem **Skills (`SKILL.md`)** bawaan (`pseudocode`, `learn`, `create-soal`) maupun kustom, composer chat dengan `@mention` konteks workspace dan `/skill` inline, **Jurnal Rollback Transaksional** saat giliran AI dibatalkan, serta deteksi & konfigurasi **CLI Tools** runtime lokal.

---

## Arsitektur Tingkat Tinggi

Silicon menerapkan pemisahan proses Electron yang ketat: Renderer berjalan dalam sandbox tanpa akses Node.js langsung, sedangkan Main Process bertindak sebagai otoritas tunggal filesystem, keamanan, eksekusi kode, dan orkestrasi ACP/MCP.

```mermaid
flowchart LR
  subgraph Renderer["Renderer Process (Svelte 5 Runes + Tailwind, sandbox: true)"]
    MainUI["Main Window\n(Workspace, Graph, Editor, Roadmap, Practice, AI Chat)"]
    SettingsUI["Settings Window\n(Umum, Tampilan, Editor, CLI Tools, Hotkeys, AI & Skills)"]
  end

  subgraph Preload["Preload Bridge (contextIsolation: true)"]
    API["window.api (7 Namespaces)"]
  end

  subgraph Main["Electron Main Process (Node.js)"]
    IPC["IPC Routers & Workspace Auth"]
    Domain["Workspace / Notes / Roadmap / Practice / CLI Tools"]
    AI["AI Orchestrator + ACP Client Pool + MCP HTTP Bridge"]
    Sec["pathGuard + atomicFile + safeStorage + Rollback Journal"]
  end

  subgraph Local["Penyimpanan Lokal"]
    UserData["userData\n(app-settings, acp/installed, window-state)"]
    WS["Workspace Dir\n(Catatan & Aset + hidden .silicon/)"]
  end

  subgraph Ext["Proses Eksternal Terisolasi"]
    ACP["External ACP Agents\n(stdio JSON-RPC 2.0)"]
    Runners["Local Compilers & Runtimes\n(Sandboxed Child Processes)"]
  end

  MainUI --> API
  SettingsUI --> API
  API --> IPC
  IPC --> Domain
  IPC --> AI
  Domain --> Sec
  AI --> Sec
  Sec --> UserData
  Sec --> WS
  AI <-->|"JSON-RPC stdio + MCP 127.0.0.1"| ACP
  Domain -->|"shell: false + env allowlist"| Runners
```

---

## Mulai Cepat (*Quick Start*)

### Prasyarat
- **Node.js** `>= 22.13` (diperlukan oleh Electron Forge v8)
- **npm** `>= 10`
- *(Opsional untuk Latihan Coding)* Compiler/runtime lokal sesuai bahasa pilihan (`python`, `node`, `g++`, `gcc`, `go`, `javac`, `rustc`, dll.) — dapat dideteksi otomatis di **Setelan -> Bahasa & CLI**.

### Menjalankan dari Source Code

```bash
# 1. Clone repositori dan install dependensi
npm install

# 2. Jalankan aplikasi dalam mode pengembangan (Hot Module Replacement)
npm run dev

# 3. Jalankan seluruh unit test (node:test)
npm test
```

### Build & Distribusi Desktop (Electron Forge)

```bash
# Build produksi (main, preload, renderer -> dist/)
npm run build

# Pratinjau hasil build produksi secara lokal
npm run preview

# Paketkan aplikasi desktop ke folder out/ (ASAR + Electron Fuses)
npm run package

# Bangun installer & arsip distribusi ke out/make/ (Squirrel Setup.exe, ZIP, deb, rpm)
npm run make
```

---

## Struktur Workspace Lokal

Setiap Workspace adalah direktori biasa di disk Anda. Folder `.silicon/` secara otomatis disembunyikan dari File Tree, pencarian, dan indeks catatan:

```text
Nama_Workspace/
├── .silicon/                       # Metadata internal Silicon (terisolasi)
│   ├── settings.json               # Konfigurasi workspace, mirror tampilan, aiDefaults, & fields[]
│   ├── session.json                # State sesi UI (tab terbuka, dock, kamera & filter graf)
│   ├── roadmaps.json               # Struktur Roadmap DAG per Field (schemaVersion: 4)
│   ├── practice/
│   │   ├── questions/              # Latihan Soal (<slug>.json, schemaVersion: 1)
│   │   └── coding/                 # Latihan Coding (<slug>/problem.json + <slug>/solutions/)
│   └── ai/
│       ├── threads/                # index.json + <threadId>.json
│       └── skills/<slug>/SKILL.md  # Skill bawaan (pseudocode, learn, create-soal) & kustom
├── Note A.md                       # Catatan Markdown bebas di root atau sub-folder mana saja
├── slide-kuliah.pdf                # Aset belajar (PDF, gambar, JSON, model 3D, dll.)
└── a folder/
    ├── Note C.md
    └── diagram.png
```

---

## Tech Stack & Struktur Repositori

### Tech Stack Inti

| Kategori | Teknologi |
| :--- | :--- |
| **Desktop Runtime & Packaging** | Electron 33, `electron-vite`, Vite 5, Electron Forge 8 (`@electron/fuses`) |
| **Frontend & Design System** | Svelte 5 (Runes), Tailwind CSS v3, Atom One Dark & Light, Lucide Icons |
| **Tipografi** | Default `Segoe UI` & `Consolas`, fallback lokal `.woff2` (`Roboto` & `Roboto Mono`), `font-list` |
| **Visualisasi & Editor** | `d3-force` (Graf Pemahaman), `@xyflow/svelte` (Roadmap DAG), `monaco-editor` (Coding) |
| **Markdown, Math, & Code** | `markdown-it`, KaTeX, `pele` (Mermaid SVG), `highlight.js`, Prettier, `sql-formatter` |

*(Direncanakan pada spesifikasi: `plotly.js` untuk plotting data dan persamaan interaktif.)*

### Peta Repositori

```text
.
├── resources/                      # Aset ikon aplikasi Silicon (silicon.svg, icon.png, icon.ico)
├── scripts/                        # Utilitas build & generator ikon (generate_icons.py)
├── src/
│   ├── main/                       # Electron Main Process
│   │   ├── ipc/                    # Router IPC modular & manajemen window/state workspace
│   │   ├── ai/                     # Orkestrasi giliran AI, skills bawaan, prompt, & 7 AI tools
│   │   ├── acp/                    # ACP client process pool, installer, & bidirectional handlers
│   │   ├── practice/               # Repository latihan, evaluator soal, & sandbox coding runner
│   │   ├── roadmap/                # Skema DAG v4, layout Sugiyama, & penyimpanan roadmap
│   │   └── utils/                  # pathGuard, atomicFile, AST mathEvaluator, YAML, acpSecurity, rollback
│   ├── preload/                    # ContextBridge API (window.api) dengan sandbox & contextIsolation
│   └── renderer/                   # Aplikasi Svelte 5 + Tailwind CSS (Main & Settings Window)
├── tests/                          # Unit tests (node:test) untuk keamanan, parser, evaluator, & graf
├── notebook-app/                   # Spesifikasi domain & dokumentasi teknis (notebook-app/docs/)
├── .rules/                         # Aturan arsitektur, desain UI, rendering, AI, dan keamanan
├── electron.vite.config.mjs        # Konfigurasi build & manual chunking (output ke dist/)
└── forge.config.mjs                # Konfigurasi pemaketan ASAR, Electron Fuses, & Makers
```

---

## Keamanan & Transparansi AI

| Lapisan | Mekanisme Pertahanan |
| :--- | :--- |
| **Otorisasi & Filesystem** | Main Process adalah otoritas tunggal `workspacePath`. Seluruh operasi file melewati `pathGuard.js` (`fs.realpath`, `fs.lstat` anti dangling-symlink, anti cross-drive Windows, anti NTFS ADS `:`, dan blokir `.silicon/`). |
| **Isolasi Electron & CSP** | `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, Content Security Policy ketat, serta Electron Fuses (`RunAsNode: false`, `OnlyLoadAppFromAsar: true`, `EnableEmbeddedAsarIntegrityValidation: true`). |
| **Evaluasi & Eksekusi Kode** | Verifikasi jawaban numerik menggunakan AST interpreter murni (tanpa `eval`/`node:vm`). Runner coding memakai `shell: false`, allowlist `process.env`, kill seluruh *process tree* saat timeout, serta redaksi hidden test cases dari IPC. |
| **ACP & MCP Hardening** | MCP bridge lokal (`127.0.0.1`) dilindungi Bearer token (`timingSafeEqual`) + validasi `Host`/`Origin`. Installer ACP menerapkan validasi `https:` per-hop anti-SSRF, verifikasi SHA-256, anti Zip-Slip, `safeStorage` untuk `customEnv`, serta permission *fail-closed*. |

---

## Dokumentasi Teknis

Dokumentasi teknis mendalam yang dapat dibaca baik oleh pengguna maupun pengembang tersedia di [**`notebook-app/docs/`**](./notebook-app/docs/README.md):

| Dokumen | Fokus Utama |
| :--- | :--- |
| [**Indeks Dokumentasi**](./notebook-app/docs/README.md) | Peta arsitektur menyeluruh, panduan baca per peran, dan status cakupan fitur |
| [**01 — Arsitektur Electron, IPC, & Keamanan**](./notebook-app/docs/01-architecture-and-shell.md) | Multi-window state machine, 7 namespace `window.api`, `pathGuard`, `atomicFile`, & Fuses |
| [**02 — Workspace & Graf Pemahaman**](./notebook-app/docs/02-workspace-and-knowledge-graph.md) | File Tree, Unified Tabs, mesin fisika `d3-force`, pertumbuhan progres, & filter rekursif |
| [**03 — Catatan Markdown & Pipeline Rendering**](./notebook-app/docs/03-notes-and-markdown-pipeline.md) | Editor 4-mode, Properti Frontmatter, Wikilinks 6-tingkat, KaTeX, Mermaid (`pele`), & Embeds |
| [**04 — Field, Perpustakaan, & Roadmap DAG**](./notebook-app/docs/04-fields-and-roadmap.md) | Probing awal, skema DAG v4, validasi ≥ 50 node, Sugiyama layout, & Svelte Flow |
| [**05 — Practice Hub (Soal & Coding)**](./notebook-app/docs/05-practice-hub.md) | Skema JSON v1, skala 1–10 (AI cap 1–5), AST math evaluator, Monaco Editor, & sandbox runner |
| [**06 — Sistem AI: External ACP, MCP, & Skills**](./notebook-app/docs/06-ai-system-and-acp-mcp.md) | ACP Registry & stdio pool, Localhost MCP Bridge, `SKILL.md`, CLI Tools, & Rollback Journal |

---

## Roadmap Pengembangan

Fitur-fitur berikut telah direncanakan pada spesifikasi domain ([`notebook-app/app-spec.md`](./notebook-app/app-spec.md)) dan akan dikembangkan secara inkremental:

- **Document Extraction:** Ekstraksi dokumen referensi (PDF, buku, slide) oleh AI menjadi kumpulan catatan Markdown terstruktur.
- **Unix CLI Practice:** Latihan interaktif perintah Unix CLI (`git`, `vim`, navigasi) menggunakan lingkungan lokal (WSL di Windows) maupun server Linux jarak jauh via SSH.
- **Git Commit Tree Visualization:** Sub-jenis *Unix CLI Practice* untuk memvisualisasikan *Commit Tree* repositori Git secara interaktif.
- **Project-Based Learning:** Rekomendasi dan bimbingan proyek perangkat lunak terarah (dapat ditautkan ke direktori luar serta menyinkronkan progres proyek ke node Roadmap).
- **Template Workspace (SE Career Learning Path):** Inisialisasi workspace otomatis berdasarkan jalur karir *Software Engineering*.
- **Architecture & Design System:** Simulasi arsitektur aplikasi beserta simulasi monitoring untuk melatih perancangan sistem.
- **Kustomisasi Tema & Visualisasi:** Tema warna kustom via CSS/JSON serta integrasi `plotly.js` untuk plotting data interaktif.

---

## Credits & Inspirasi

- **Konsep Pembelajaran:** [Agent Harness for Learning Things](https://youtu.be/nfTDljFG2g0?si=6XRmJVimMxPDhQbu), [NeetCode](https://neetcode.io/), [getcracked](https://getcracked.io/), [Boot.dev](https://www.boot.dev/), [Roadmap.sh](https://roadmap.sh/roadmaps)
- **Antarmuka & Pengalaman Pengguna:** [Obsidian](https://obsidian.md/), [Zed](https://zed.dev/), [JetBrains IDE](https://www.jetbrains.com/)
- **Referensi Kurikulum:** [MIT OCW](https://ocw.mit.edu/), [freeCodeCamp](https://www.youtube.com/@freecodecamp)

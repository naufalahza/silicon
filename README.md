<p align="center">
  <img src="./resources/icon.png" alt="Silicon Logo" width="96" height="96" />
</p>

<h1 align="center">Silicon</h1>

<p align="center">
  <strong>AI-Integrated Software Engineering Learning Environment</strong>
</p>

<p align="center">
  Aplikasi desktop lokal untuk melatih literasi dan pemahaman mendalam di berbagai bidang <em>Software Engineering</em> melalui <strong>Discovery-Based Learning</strong>, <strong>Interactive Knowledge Graph</strong>, <strong>Roadmap Kurikulum DAG</strong>, dan <strong>Practice Hub</strong> terintegrasi AI.
</p>

---

## Filosofi Pembelajaran

Berbeda dari kursus konvensional yang sekadar menyuapi materi jadi, **Silicon** memposisikan AI sebagai mentor kurikulum dan evaluator di atas sistem file lokal (*local-first workspace*) milik pelajar:

1. **Workspace Lokal & Sumber Belajar:** Pelajar memulai dari workspace kosong sebagai ruang penyimpanan catatan dan aset lokal, serta diharuskan menyiapkan sumber belajar (referensi internet, buku teks, atau slide PPT) terlebih dahulu sebagai patokan belajar.
2. **Field, Perpustakaan, & Probing Awal:** Pelajar membuat **Field** (setara mata kuliah perguruan tinggi) yang dikaitkan otomatis oleh AI dengan *Software Engineering*. Saat pembuatan Field, AI melakukan **probing awal** melalui beberapa soal ilmu dasar untuk memetakan pemahaman dan lubang pengetahuan (*knowledge gaps*), lalu menyusun roadmap yang tersimpan di **Perpustakaan**.
3. **Interactive Curriculum Roadmap (`@xyflow/svelte`):** AI menyusun peta kurikulum DAG komprehensif (**minimum 50 node topik ilmu** per Field) berdasarkan kurikulum perguruan tinggi terpercaya, lengkap dengan sumber bacaan/video eksternal serta pelacakan progres.
4. **Knowledge Graph (`d3-force`):** Visualisasi graf pemahaman interaktif yang menghubungkan catatan, tautan internal (`[[...]]` & Markdown links), alias, dan klaster Field — lengkap dengan filter rekursif, pengelompokan warna/klaster, serta pengaturan fisika dan tampilan graf.
5. **Discovery-Based Learning & Batasan AI:** AI memandu pelajar mencari referensi dan mereview hasil temuan, bukan menyuapi materi. Pelajar meringkas pemahaman sendiri pada catatan Markdown (`.md`) di editor **Visual (WYSIWYG) / Source / Raw / Read** dengan dukungan **KaTeX**, **Mermaid (`pele`)**, **Wikilinks**, **Embeds**, **Footnotes**, dan **Frontmatter Properties**.
   - **Batasan AI:** AI tidak membuat catatan berisi materi kecuali diminta secara eksplisit, dan tidak membuat roadmap apabila materi/sumber relevan yang tersedia belum mencukupi.
6. **Practice Hub (Latihan Soal & Latihan Coding):**
   - **Latihan Soal:** Mendukung gaya *to-the-point* maupun *long-form*, pohon **`sub_questions` multi-lapis rekursif**, ruang proses pengerjaan (teks, dengan rencana dukungan gambar per soal/sub-soal), serta **4 tipe jawaban**: *Pilihan Ganda* (default 5 opsi `A`–`E`, atau 2 opsi untuk Benar/Salah), *Isian Bilangan* (terverifikasi evaluator matematika AST aman), *Isian Singkat*, dan *Teks Markdown*.
   - **Latihan Coding:** Dilengkapi editor **Monaco**, test runner lokal multi-bahasa (8 bahasa), mode **Implementasi** (*LeetCode-style*) dan **Debugging** (2 tahap: identifikasi bug -> perbaiki kode), serta mode bahasa *restricted* atau *free*.
   - **Skala Kesulitan 1–10:** Tingkat 1 (elementer), tingkat 5 (persiapan ujian tingkat Sarjana), hingga tingkat 10 (setara olimpiade internasional). Pembuatan soal oleh AI dibatasi ketat pada level **1–5**; level **6–10** hanya berasal dari impor soal buatan manusia atau **OCR teks soal**.

## Fitur Utama

- **Dual-Mode AI Architecture:**
  - **Direct LLM Providers:** Mendukung **Google Gemini**, **Anthropic Claude**, **OpenAI**, serta inferensi lokal via **Ollama** dan **llama.cpp**.
  - **External ACP Agents & Localhost MCP Bridge:** Terintegrasi dengan agen eksternal dari ACP Registry (`binary`, `npx`, `uvx`) melalui **Agent Client Protocol (ACP)** dan **Streamable HTTP MCP Bridge** lokal (`127.0.0.1`) yang diamankan dengan Bearer token serta validasi `Host`/`Origin`.
  - **Modular AI Agents & Skills:** Mendukung 4 peran agen (`TEACHING_AGENT`, `RESEARCH_AGENT`, `CODING_AGENT`, `EVALUATION_AGENT`), katalog `SKILL.md` bawaan (`pseudocode`, `interactive-design`, `create-field`, `create-soal`) maupun kustom, serta composer chat dengan `@mention` konteks workspace dan `/skill` inline.
  - **Zero-Fallback Transparency:** Tidak pernah jatuh diam-diam ke bank soal lokal palsu, template roadmap mini statis, atau respons AI tiruan; setiap kegagalan provider dilaporkan secara jujur dengan aksi pemulihan.
- **Desain Desktop Modern:**
  - Tema **Atom One Dark** dan **Atom One Light** dengan tata letak terinspirasi dari **Obsidian**, **Zed**, dan **JetBrains IDE**.
  - Tipografi default **`Segoe UI`** & **`Consolas`** (dengan fallback font lokal variable `.woff2` **`Roboto`** & **`Roboto Mono`**) serta pemilih font sistem via `font-list`.
  - Multi-window frameless (jendela utama + jendela Setelan terpisah), unified tab bar, panel dock resizable, shortcut keyboard kustom, serta persistensi sesi workspace otomatis.

## Tech Stack

| Kategori | Teknologi |
| :--- | :--- |
| **Desktop Runtime & Build** | Electron 33, `electron-vite`, Vite 5, Electron Forge 8 |
| **Frontend & Styling** | Svelte 5 (Runes), Tailwind CSS v3, Lucide Icons |
| **Visualisasi & Editor** | `d3-force` (Knowledge Graph), `@xyflow/svelte` (Roadmap DAG), `monaco-editor` (Coding Practice) |
| **Markdown, Math, Diagram & Code** | `markdown-it`, KaTeX, `pele` (Mermaid SVG), `highlight.js`, Prettier, `sql-formatter` |
| **Sistem & Keamanan** | Electron `contextBridge`, `sandbox: true`, Electron Fuses, `safeStorage`, `font-list`, AST Math Evaluator |

*(Direncanakan pada spesifikasi: `plotly.js` untuk plotting data/persamaan interaktif.)*

## Struktur Direktori Workspace

Setiap workspace adalah folder lokal biasa di perangkat pengguna dengan organisasi folder catatan & aset yang sepenuhnya bebas:

```text
Nama_Workspace/
├── .silicon/                       # Metadata internal Silicon (tersembunyi dari File Tree)
│   ├── practice/
│   │   ├── questions/              # Latihan Soal (<slug>.json, schemaVersion: 1)
│   │   └── coding/                 # Latihan Coding (<slug>/problem.json + <slug>/solutions/)
│   ├── settings.json               # Konfigurasi workspace, mirror tampilan, aiDefaults, & fields[]
│   ├── session.json                # State sesi UI (tab terbuka, dock, kamera & filter graf)
│   ├── roadmaps.json               # Struktur Roadmap DAG per Field (schemaVersion: 4)
│   └── ai/
│       ├── threads/                # index.json + <threadId>.json
│       ├── agents/                 # TEACHING/RESEARCH/CODING/EVALUATION_AGENT.md
│       └── skills/<slug>/SKILL.md  # Skill modular bawaan & kustom
├── Note A.md                       # Catatan Markdown (.md) bebas di root atau sub-folder mana saja
├── image1.png                      # Aset gambar, PDF, data JSON, model 3D, slide, dll.
├── data.json
├── model.obj
└── a folder/                       # Organisasi folder sepenuhnya dikelola pengguna
    ├── Note C.md
    └── image2.png
```

## Menjalankan & Memaketkan Proyek

### Prasyarat
- **Node.js** `>= 22.13` (untuk Electron Forge v8)
- **npm** `>= 10`

### Instalasi, Development, & Distribusi (Electron Forge)

```bash
# 1. Install dependensi
npm install

# 2. Jalankan aplikasi dalam mode pengembangan (hot reload)
npm run dev

# 3. Jalankan unit tests
npm test

# 4. Build produksi (main, preload, renderer -> dist/)
npm run build

# 5. Preview hasil build produksi
npm run preview

# 6. Paketkan aplikasi desktop ke folder out/ (ASAR + Electron Fuses)
npm run package

# 7. Bangun installer & arsip distribusi ke out/make/ (Squirrel Setup.exe, ZIP, deb/rpm sesuai OS)
npm run make
```

## Struktur Repositori

```text
.
├── resources/                      # Aset ikon aplikasi Silicon (silicon.svg, icon.png, icon.ico)
├── scripts/                        # Utilitas build/aset (generate_icons.py)
├── src/
│   ├── main/                       # Electron Main Process (IPC, file/note/roadmap/practice/AI/ACP/MCP)
│   │   ├── ai/                     # Adapter LLM, katalog model, prompt builder, utilitas roadmap
│   │   └── utils/                  # Path guard, atomic file, AST math evaluator, YAML, link resolver, ACP security
│   ├── preload/                    # ContextBridge API (window.api) dengan sandbox & contextIsolation
│   └── renderer/                   # Aplikasi Svelte 5 + Tailwind CSS
│       ├── public/                 # Aset publik renderer (favicon silicon.svg)
│       └── src/                    # Komponen UI, editor, graph view, roadmap, practice hub, & AI chat
├── tests/                          # Unit test (node:test) untuk pathGuard, mathEvaluator, parser, graph, links, dll.
├── forge.config.mjs                # Konfigurasi pemaketan & distribusi Electron Forge (ASAR, Fuses, Makers)
├── electron.vite.config.mjs        # Konfigurasi build electron-vite (output ke dist/)
├── notebook-app/                   # Spesifikasi domain, sintaks, UI, & dokumentasi teknis (notebook-app/docs/)
├── .rules/                         # Aturan arsitektur, desain UI, rendering, AI, dan keamanan
└── AGENTS.md                       # Panduan ringkas proyek untuk pengembang & agen AI
```

## Keamanan & Kualitas Kode

- **Otorisasi Workspace & Path Guard Terpusat:** Main Process adalah satu-satunya otoritas `workspacePath`. Seluruh akses file melewati validasi `realpath`, `lstat` anti dangling-symlink, pengecekan cross-drive Windows, pencegahan NTFS ADS (`:`) & *path traversal*, serta isolasi penuh direktori `.silicon/`.
- **Strict Sandboxing, CSP, & Electron Fuses:** Renderer berjalan dengan `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, serta Content Security Policy ketat; binary rilis dikunci dengan `@electron/fuses` (`RunAsNode: false`, `EnableNodeOptionsEnvironmentVariable: false`, `EnableNodeCliInspectArguments: false`, `EnableEmbeddedAsarIntegrityValidation: true`, `OnlyLoadAppFromAsar: true`).
- **Evaluasi Matematika & Sandbox Runner Kode:** Verifikasi jawaban numerik menggunakan parser ekspresi matematika murni berbasis AST (tanpa `eval`/`node:vm`), dan eksekutor kode latihan menyaring `process.env` ke allowlist minimal, mematikan seluruh *process tree* saat timeout, serta menyensor hidden test case dari IPC.
- **Kredensial Terenkripsi & ACP/MCP Hardening:** API Key provider LLM dan `customEnv` agen ACP disimpan terenkripsi menggunakan `safeStorage` di direktori `userData` lokal. MCP bridge menggunakan Bearer token + cek `Host`/`Origin`; installer ACP menerapkan validasi `https:` per-hop, anti-SSRF, SHA-256, anti Zip-Slip, serta permission fail-closed.

## Roadmap Pengembangan

- **Document Extraction:** Ekstraksi dokumen referensi (PDF/buku/slide) oleh AI menjadi kumpulan catatan Markdown terstruktur.
- **Unix CLI Practice:** Latihan interaktif perintah Unix CLI (navigasi, `git`, `vim`, dll.) menggunakan sistem lokal (koneksi WSL di Windows) maupun server Linux jarak jauh via SSH.
- **Git Commit Tree Visualization:** Sub-jenis dari *Unix CLI Practice* yang memvisualisasikan *Commit Tree* repositori Git/GitHub (terinspirasi dari [Learn Git Branching](https://learngitbranching.js.org/)).
- **Project-Based Learning:** Rekomendasi dan bimbingan proyek perangkat lunak terarah (estimasi waktu, framework, bahasa) tanpa menuliskan keseluruhan kode; proyek dapat dihubungkan dengan direktori luar serta dikaitkan ke Field agar progres proyek dihitung sebagai progres node pada roadmap.
- **Template Workspace (SE Career Learning Path):** Fitur penjelajahan dan inisialisasi workspace otomatis berdasarkan jalur karir *Software Engineering*.
- **Architecture & Design System:** Simulasi arsitektur aplikasi khayalan dengan simulasi monitoring untuk melatih perancangan arsitektur optimal pada berbagai studi kasus sistem.
- **Kustomisasi Tema:** Dukungan tema warna kustom untuk antarmuka, editor kode, dan sintaks melalui file CSS atau JSON.

## Credits dan Inspirasi

#### Konsep Aplikasi
- [Agent Harness for Learning Things](https://youtu.be/nfTDljFG2g0?si=6XRmJVimMxPDhQbu)
- [NeetCode](https://neetcode.io/)
- [getcracked](https://getcracked.io/)
- [Boot.dev](https://www.boot.dev/)
- [Roadmap.sh](https://roadmap.sh/roadmaps)

#### UI
- [Obsidian](https://obsidian.md/)
- [Zed](https://zed.dev/)
- [JetBrains IDE](https://www.jetbrains.com/)

#### Referensi Belajar dan Kurikulum
- [MIT OCW](https://ocw.mit.edu/)
- [freeCodeCamp](https://www.youtube.com/@freecodecamp)

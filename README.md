<p align="center">
  <img src="./resources/icon.png" alt="Silicon Logo" width="96" height="96" />
</p>

<h1 align="center">Silicon</h1>

<p align="center">
  <strong>AI-Integrated Software Engineering Learning Environment</strong>
</p>

<p align="center">
  Aplikasi desktop lokal untuk membangun pemahaman mendalam di berbagai bidang <em>Software Engineering</em> melalui <strong>Discovery-Based Learning</strong>, <strong>Interactive Knowledge Graph</strong>, <strong>Roadmap Kurikulum DAG</strong>, dan <strong>Practice Hub</strong> terintegrasi AI.
</p>

---

## Filosofi Pembelajaran

Berbeda dari kursus konvensional yang sekadar menyuapi materi jadi, **Silicon** memposisikan AI sebagai mentor kurikulum dan evaluator di atas sistem file lokal (*local-first workspace*) milik pelajar:

1. **Workspace, Field, & Knowledge Graph (`d3-force`):** Mulai dari workspace kosong untuk mengelola ruang belajar lokal. Setiap bidang ilmu (*Field*, setara mata kuliah perguruan tinggi) terhubung secara visual melalui graf simpul catatan interaktif.
2. **Probing Awal:** Saat membuat Field baru, AI menguji pemahaman fundamental pelajar terlebih dahulu untuk memetakan kekuatan awal dan celah pemahaman (*knowledge gaps*).
3. **Interactive Curriculum Roadmap (`@xyflow/svelte`):** AI menyusun peta kurikulum DAG komprehensif (target 50+ node topik per Field) yang dikaitkan langsung dengan penerapan *Software Engineering*, lengkap dengan sumber bacaan/referensi eksternal.
4. **Discovery-Based Note Taking:** AI memandu pelajar mencari dan membaca referensi eksternal (atau mengimpor buku/slide ke `sources/`), lalu meringkas pemahaman ke dalam catatan Markdown (`.md`) menggunakan editor **WYSIWYG / Source / Read** dengan dukungan **KaTeX** dan **syntax highlighting**.
5. **Practice Hub (Soal & Coding):**
   - **Latihan Soal:** Mendukung gaya *to-the-point* maupun *long-form*, pohon **`sub_questions` multi-lapis rekursif**, serta 4 tipe jawaban (*Pilihan Ganda 5 opsi A–E*, *Isian Bilangan* dengan evaluator matematika aman, *Isian Singkat*, dan *Teks Markdown*).
   - **Latihan Coding:** Dilengkapi editor **Monaco**, test runner lokal multi-bahasa, mode **Implementation** (*LeetCode-style*) dan **Debugging** (2 tahap: identifikasi bug -> perbaiki kode), serta mode bahasa *restricted* atau *free*.
   - **Skala Kesulitan 1–10:** Pembuatan soal oleh AI dibatasi ketat pada level **1–5** (elementer hingga setara ujian sarjana); level **6–10** (hingga setara olimpiade) berasal dari impor soal buatan manusia/OCR.

---

## Fitur Utama

- **Dual-Mode AI Architecture:**
  - **Direct LLM Providers:** Mendukung **Google Gemini**, **Anthropic Claude**, **OpenAI**, serta inferensi lokal via **Ollama** dan **llama.cpp**.
  - **External ACP Agents & Localhost MCP Bridge:** Terintegrasi dengan agen eksternal melalui **Agent Client Protocol (ACP)** dan **Streamable HTTP MCP Bridge** lokal (`127.0.0.1`) yang diamankan dengan Bearer token serta validasi `Host`/`Origin`.
  - **Modular AI Agents & Skills:** Mendukung agen terstruktur (`TEACHING_AGENT`, `RESEARCH_AGENT`, `CODING_AGENT`, `EVALUATION_AGENT`) serta katalog `SKILL.md` bawaan maupun kustom yang dapat dikelola langsung dari Setelan.
  - **Zero-Fallback Transparency:** Tidak pernah jatuh diam-diam ke bank soal palsu atau respons AI tiruan; setiap kegagalan provider dilaporkan secara jujur dengan aksi pemulihan.
- **Desain Desktop Modern:**
  - Tema **Atom One Dark** dan **Atom One Light** dengan tata letak terinspirasi dari **Obsidian**, **Zed**, dan **JetBrains IDE**.
  - Tipografi default **`Segoe UI`** & **`Consolas`** (dengan fallback font lokal variable `.woff2` **`Roboto`** & **`Roboto Mono`**) serta dukungan pemilihan font sistem melalui `font-list`.
  - Multi-window frameless (jendela utama + jendela Setelan terpisah), unified tab bar, command & hotkey yang dapat dikustomisasi, serta persistensi sesi workspace.

---

## Tech Stack

| Kategori | Teknologi |
| :--- | :--- |
| **Desktop Runtime & Build** | Electron 33, `electron-vite`, Vite 5, Electron Forge 8 |
| **Frontend & Styling** | Svelte 5 (Runes), Tailwind CSS v3, Lucide Icons |
| **Visualisasi & Editor** | `d3-force` (Graph View), `@xyflow/svelte` (Roadmap DAG), `monaco-editor` (Coding Practice) |
| **Markdown, Math & Formatting** | `markdown-it`, KaTeX, `highlight.js`, Prettier, `sql-formatter` |
| **Sistem & Keamanan** | Electron `contextBridge`, `sandbox: true`, Electron Fuses, `safeStorage`, `font-list`, AST Math Evaluator |

---

## Struktur Direktori Workspace

Setiap workspace adalah folder lokal biasa di perangkat pengguna:

```text
Nama_Workspace/
├── .silicon/                       # Metadata internal Silicon (tersembunyi dari File Tree)
│   ├── settings.json               # Konfigurasi workspace, tampilan, default AI, & daftar Field
│   ├── session.json                # State sesi UI (tab terbuka, dock, kamera graf, filter)
│   ├── roadmaps.json               # Struktur Roadmap DAG per Field
│   └── ai/
│       ├── threads/                # Riwayat percakapan AI per thread
│       ├── agents/                 # Definisi peran agen AI
│       └── skills/<slug>/SKILL.md  # Skill modular bawaan & kustom
├── notes/<Field>/                  # Catatan Markdown (.md) milik pelajar
├── sources/<Field>/                # Referensi eksternal (PDF, PPT, buku, dll.)
└── practice/
    ├── questions/                  # Latihan Soal (blok YAML ~~~question)
    └── coding/                     # Latihan Coding (~~~coding-spec + _solutions/<slug>/)
```

---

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

---

## Struktur Repositori

```text
.
├── resources/                      # Aset ikon aplikasi Silicon (silicon.svg, icon.png, icon.ico)
├── scripts/                        # Utilitas build/aset (generate_icons.py)
├── src/
│   ├── main/                       # Electron Main Process (IPC, file/note/roadmap/practice/AI/ACP/MCP)
│   │   ├── ai/                     # Adapter LLM & katalog model
│   │   └── utils/                  # Path guard, AST math evaluator, YAML parser, ACP security, Squirrel startup
│   ├── preload/                    # ContextBridge API (window.api) dengan sandbox & contextIsolation
│   └── renderer/                   # Aplikasi Svelte 5 + Tailwind CSS
│       ├── public/                 # Aset publik renderer (favicon silicon.svg)
│       └── src/                    # Komponen UI, editor, graph view, roadmap, & practice hub
├── tests/                          # Unit test (node:test) untuk pathGuard, mathEvaluator, parser, layout, dll.
├── forge.config.mjs                # Konfigurasi pemaketan & distribusi Electron Forge (ASAR, Fuses, Makers)
├── electron.vite.config.mjs        # Konfigurasi build electron-vite (output ke dist/)
├── notebook-app/                   # Dokumen spesifikasi domain, sintaks, UI, dan aset desain
├── .rules/                         # Aturan arsitektur, desain UI, rendering, AI, dan keamanan
└── AGENTS.md                       # Panduan ringkas proyek untuk pengembang & agen AI
```

---

## Keamanan & Kualitas Kode

- **Path Guard Terpusat:** Seluruh akses file workspace melewati validasi `realpath`, pengecekan cross-drive Windows, pencegahan *path traversal* & symlink escape, serta isolasi penuh direktori `.silicon/`.
- **Strict Sandboxing, CSP, & Electron Fuses:** Renderer berjalan dengan `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, serta Content Security Policy ketat; binary rilis dikunci dengan `@electron/fuses` (`RunAsNode: false`, `EnableNodeOptionsEnvironmentVariable: false`, `EnableNodeCliInspectArguments: false`, `EnableEmbeddedAsarIntegrityValidation: true`, `OnlyLoadAppFromAsar: true`).
- **Evaluasi Matematika & Kode Aman:** Verifikasi jawaban numerik menggunakan parser ekspresi matematika murni berbasis AST (tanpa `eval`/`vm`), dan eksekutor kode latihan menyaring environment variables serta menghentikan seluruh *process tree* saat timeout.
- **Kredensial Terenkripsi:** API Key provider LLM dan environment variables agen ACP disimpan terenkripsi menggunakan `safeStorage` milik Electron di direktori `userData` lokal (bukan di dalam folder workspace).

---

## Roadmap Pengembangan

- **Template Workspace (SE Career Learning Path):** Fitur penjelajahan dan inisialisasi workspace otomatis berdasarkan jalur karir *Software Engineering* 
- **Project-Based Learning (`projects/`):** Rekomendasi dan bimbingan proyek perangkat lunak terarah tanpa menuliskan keseluruhan kode proyek.
- **Study Cases & Rich Assets (`practice/study_cases/`, `assets/`):** Dukungan penuh latihan studi kasus, plotting data interaktif, dan viewer model 3D.


---

## Credits dan Inspirasi
#### Konsep Aplikasi
- [Agent Harness for Learning Things](https://youtu.be/nfTDljFG2g0?si=6XRmJVimMxPDhQbu)
- [NeetCode](https://neetcode.io/)
- [getcracked](https://getcracked.io/)
#### UI
- [Obsidian](https://obsidian.md/)
- [Zed](https://zed.dev/)
- [JetBrains IDE](https://www.jetbrains.com/)
#### Referensi Belajar dan Kurikulum
- [MIT OCW](https://ocw.mit.edu/)
- [freeCodeCamp](https://www.youtube.com/@freecodecamp)

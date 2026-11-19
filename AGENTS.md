# AGENTS.md — Aplikasi Pembelajaran Software Engineering Terintegrasi AI

> [!IMPORTANT]
> **Catatan Penting:** Spesifikasi utama proyek ini bersumber dari [`notebook-app/app-spec.md`](./notebook-app/app-spec.md), [`notebook-app/syntax.md`](./notebook-app/syntax.md), [`notebook-app/ui.md`](./notebook-app/ui.md), dan [`notebook-app/functional-requirements.md`](./notebook-app/functional-requirements.md) beserta aset referensi di [`notebook-app/_assets/`](./notebook-app/_assets/). Isi dari dokumen spesifikasi dan wireframe akan selalu berubah semasa proses development aplikasi—selalu sinkronkan implementasi dengan dokumen di `notebook-app/` dan aturan modular di dalam direktori [`.rules/`](./.rules/).

> [!CAUTION]
> **1. LARANGAN MUTLAK MENAMPILKAN DATA INTERNAL SISTEM & KODE REQUIREMENT (`FR-XX-XX`) DI UI PENGGUNA!**
> Aplikasi yang di-deliver ke user **WAJIB BUTA (blind) terhadap metadata spesifikasi & dokumentasi internal developer**:
> - **DILARANG KERAS** menampilkan kode Functional Requirement (`FR-01-01`, `FR-02-05`, `FR-03-14`, dst.), nama file wireframe (`graph.png`, `ask.png`, `latihan.png`, dst.), istilah variabel/prompt sistem internal (`TEACHING_AGENT.md`, `~~~question`, `.app/`), atau teks anotasi dokumen spesifikasi pada antarmuka pengguna (UI), baik pada judul, badge, tooltip, placeholder, deskripsi tombol, empty state, maupun pesan error/log.
> - Kode `FR-XX-XX` dan nama file `.png` di dalam dokumen ini **murni referensi pelacakan internal untuk developer/agent**, bukan bagian dari teks UI!
>
> **2. JANGAN MENIRU WIREFRAME SECARA MENTAH-MENTAH!**
> Gambar-gambar di dalam `notebook-app/_assets/wireframe/` **HANYALAH sketsa kasar (low-fidelity wireframe)** untuk menjelaskan konsep fitur dan alur informasi:
> - **DILARANG KERAS** mengimplementasikan UI yang terlihat seperti gambar sketsa/wireframe (jangan gunakan kotak putih polos, garis tepi/border hitam tebal kaku `2px solid black`, sudut kotak yang kaku tanpa hierarki, tombol kotak bergaris hitam, atau tata letak kosong yang kaku).
> - **DILARANG KERAS** menyalin teks placeholder mentah atau artefak gambar dari wireframe ke dalam UI produksi (seperti teks `"Deskripsi 1 kalimat - teks teks teks"`, `"Teks Prompt User"`, `"Nama Topik 2"`, atau menempelkan gambar statis `roadmap.sh`).
> - **WAJIB** mengubah dan menerjemahkan setiap konsep pada wireframe menjadi **UI aplikasi desktop yang proper, modern, rapi, dan profesional** dengan mengacu pada standar kualitas visual **Obsidian**, **Zed**, dan **JetBrains IDE** (menggunakan palet warna **Atom One Dark / Light**, surface elevation berlapis, border halus `1px`, tipografi proporsional, ikon **Lucide** yang konsisten, serta micro-interactions yang halus).

---

## 1. Gambaran Umum Proyek (Project Overview)

**Aplikasi Pembelajaran Software Engineering Terintegrasi AI** adalah aplikasi desktop berbasis **Electron + Electron Vite + Svelte + Tailwind CSS** yang bertujuan untuk melatih pemahaman terkait beberapa bidang dalam *Software Engineering*.

### Sistem Pembelajaran Utama (`notebook-app/app-spec.md`)
1. **Workspace, Mind Map Graph View, & Field:**
   - Pelajar memulai dengan membuat **Workspace** kosong (atau menggunakan template **SE Career Learning Path**) mengenai apa yang akan dipelajari.
   - Aplikasi menampilkan graf mind map (mirip seperti *Graph View* pada Obsidian) menggunakan `d3-force`.
   - Pelajar membuat **Field** mengenai bidang ilmu yang ingin dipelajari (Sistem AI secara otomatis mengaitkan topik tersebut dengan *Software Engineering*). Field yang dibuat berupa folder yang berisi beberapa **Node** catatan materi.
   - Dalam pembuatan Field, AI melakukan evaluasi kemampuan awal (*probing*) kepada pelajar dengan memberikan sekitar **5–10 soal ilmu dasar** untuk melihat sejauh mana pemahaman dan mencari lubang pemahaman (*knowledge gaps*). Kemudian sistem membolehkan pelajar untuk membuat **Node** catatan.
   - Setiap Field memiliki **Dasbor** yang menampilkan performa pelajar (*Radar Chart* kemampuan, akses ke *Roadmap* kurikulum interaktif, daftar *Latihan*, manajemen *Sumber Belajar*, dan panel *Chat AI*) yang diupdate setiap kali pelajar melakukan aktivitas penting seperti mengerjakan soal.
2. **Note Taking & Active Recall (Blurting):**
   - Pelajar dapat membuat catatan berupa file Markdown (`.md`) yang dapat diedit di dalam aplikasi menggunakan editor **WYSIWYG**, serta menguji ingatan melalui catatan **Blurt** sementara.
3. **Discovery-Based Learning:**
   - AI membuat silabus berdasarkan kurikulum yang sudah terpercaya dan efektif dalam pendidikan perguruan tinggi, namun **AI tidak membuat materi secara langsung**, melainkan memandu pelajar mencari materi.
   - Pelajar diberikan tugas membaca materi atau menonton video dari sumber yang direkomendasikan oleh AI (atau sumber di `sources/`), kemudian membuat ringkasan materi yang dipelajari pada catatan **Node**, lalu menguji diri dengan menyelesaikan soal atau studi kasus di `practice/`.
4. **Project-Based Learning:**
   - AI merekomendasikan proyek perangkat lunak yang spesifikasinya bisa diatur (estimasi waktu pengerjaan, framework, bahasa pemrograman, dll.).
   - **AI tidak digunakan untuk membuat keseluruhan proyek**, melainkan hanya untuk memandu pelajar dan memberikan feedback.

### SE Career Learning Path (`notebook-app/app-spec.md`)
Aplikasi menyediakan jalur pembelajaran karir *Software Engineering* utama:
- **Backend Engineer**
- **DevOps**
- **Quantitative Developer**
- **AI Engineer**
- **Game Developer**

> [!IMPORTANT]
> **Kebijakan Transparansi AI & Larangan Fallback Diam-diam:**
> Sistem **DILARANG KERAS** menggunakan bank soal lokal atau respons AI tiruan (*canned/mock response*) secara diam-diam jika terjadi error koneksi, API key kosong, kuota habis (429), atau kegagalan parsing AI. Seluruh komponen wajib memberikan transparansi penuh kepada pengguna mengenai kegagalan AI dengan bahasa yang ramah pengguna (tanpa mengekspos kode requirement internal).

---

## 2. Tech Stack & Library Aplikasi Desktop

Sesuai [`notebook-app/app-spec.md`](./notebook-app/app-spec.md) dan [`notebook-app/ui.md`](./notebook-app/ui.md), daftar framework dan library yang digunakan *(dapat ditambahkan/diubah kapan saja)*:

- **Desktop Runtime & Build Tool:**
  - **Electron**
  - **Electron Vite** (`electron-vite`)
- **Frontend Framework:** **Svelte**
- **Styling:** **Tailwind CSS** (dengan tema default **Atom One Dark / Light** dan kualitas desain setara **Obsidian**, **Zed**, serta **JetBrains IDE**)
- **Markdown Parser:** **`markdown-it`** (beserta dukungan editor WYSIWYG, frontmatter YAML, dan komponen soal YAML block `~~~question`)
- **Icon Library:** **Lucide Icon** (<https://lucide.dev> — `@lucide/svelte` / `lucide-svelte`)
- **Data, Function & Performance Visualization:** **`plotly.js`** (<https://plotly.com/javascript/>) untuk plotting grafik data, grafik persamaan variabel tunggal/multivariabel, dan *Radar Chart Performa Pelajar*
- **Math Typesetting:** **KaTeX** (<https://katex.org/>) untuk me-render persamaan matematika
- **Interactive Graph View:** **`d3-force`** (<https://d3js.org/d3-force>) untuk me-render graf catatan dan klaster Field
- **Pele:** (<https://pele.run/>)
- **System Font Discovery:** **`font-list`** untuk mendeteksi font yang terinstal pada sistem operasi pengguna (`Sans Serif` default ke **Roboto**, `Monospace` default ke **Cascadia Code**)

### Prinsip Pemisahan Tanggung Jawab (Electron Security & IPC)
1. **Main Process (`electron/main` / `src/main`)**:
   - Mengelola operasi file system lokal pada direktori **Workspace** (`.app/`, `assets/`, `sources/`, `projects/`, `notes/`, `practice/`) dan menyembunyikan folder `.app/` dari *File Tree* UI.
   - Mendeteksi daftar font yang terinstal di sistem pengguna menggunakan **`font-list`** untuk diteruskan ke pengaturan tampilan (`Appearance`).
   - Menangani integrasi multi-provider AI Cloud (**Anthropic**, **OpenAI**, **Google**) maupun **AI Lokal** (**Ollama** atau **llama.cpp / `llama.app`**), pemilihan model per aspek, serta peringatan limit penggunaan provider.
   - Menyediakan eksekusi **5 AI Tools** secara aman dan terisolasi:
     1. **Baca File**
     2. **Tulis File**
     3. **Pencarian Web**
     4. **Eksekusi Script Terminal** (tergantung sistem operasi)
     5. **Membuat aplikasi Streamlit sederhana**
2. **Preload Script (`electron/preload` / `src/preload`)**:
   - Mengekspos jembatan API terbatas via `contextBridge` ke Renderer Process (`contextIsolation: true`, `nodeIntegration: false`).
3. **Renderer Process (`src/renderer` — Svelte)**:
   - Mengimplementasikan seluruh antarmuka pengguna menggunakan komponen **Svelte** yang bersih dari istilah/kode spesifikasi internal dan dipoles secara profesional bergaya IDE/knowledge-base modern (Obsidian / Zed / JetBrains IDE).

---

## 3. Struktur Direktori Workspace (`notebook-app/syntax.md`)

Setiap **Workspace** merupakan direktori lokal user yang digunakan untuk mengakses beberapa **Node** dengan struktur standar berikut:

```mermaid
treeView-beta
	Nama_Workspace/
		.app/ ## tidak terbaca dalam file tree, nama .app masih berupa placeholder
			settings.json
			ai/
				skills/
					pseudocode/
						SKILL.md
					interactive-design/
						SKILL.md
					...
				agents/
					TEACHING_AGENT.md
					RESEARCH_AGENT.md
					CODING_AGENT.md
		assets/
			images/
				image1.png
				image2.png
			data-sources/
				data.json
			3d-models/
				model.obj
			...
		sources/ ## Sumber materi eksternal (PPT, buku, dll)
			...
		projects/
			...
		notes/ ## catatan
			SubTopic1/
				Node_A.md
				Node_B.md
			SubTopic2/
				SubSubTopic/
					Node_C.md
			...
		practice/
			questions/ ## latihan soal
			coding/ ## latihan coding
			study_cases/ ## latihan studi kasus
```

*(Catatan: Selain `TEACHING_AGENT.md`, `RESEARCH_AGENT.md`, dan `CODING_AGENT.md`, direktori `.app/ai/agents/` juga mendukung `EVALUATION_AGENT.md` sesuai kebutuhan evaluasi pada User Flow).*

---

## 4. User Flow & Alur Pembelajaran (`notebook-app/syntax.md`)

> **Peringatan untuk AI Coding Agent:** Kode `FR-XX-XX` dan nama file `.png` di dalam diagram di bawah ini adalah **anotasi dokumentasi internal** untuk memetakan alur ke spesifikasi. **JANGAN PERNAH** merender teks `FR-XX-XX` atau nama file `.png` tersebut ke dalam layar aplikasi!

```mermaid
flowchart TD
    subgraph Init["1. Inisialisasi & Workspace"]
        Start(["Mulai Aplikasi"]) --> Workspace["Buat / Buka Workspace"]
        Workspace --> GraphView["Graph View Workspace"]
    end

    subgraph OnboardingField["2. Pembuatan Field & Probing Awal"]
        GraphView -->|"Input / Klik Buat Bidang"| ModalField["Inisiasi Bidang Baru"]
        ModalField -->|"Input Nama Field & Spesifikasi"| AgentInit["Research & Teaching Agent: Cari Referensi & Susun Silabus"]
        AgentInit --> Probing["Evaluasi Awal / Probing 5-10 Soal Dasar"]
        Probing -->|"Jawab Opsi / 'Saya tidak tau'"| ProbingCheck{"Masih ada soal probing?"}
        ProbingCheck -->|"Ya"| Probing
        ProbingCheck -->|"Selesai"| StudyPlan["Rencana Belajar: Mindmap & Roadmap"]
        StudyPlan -->|"Input 'Ubah perencanaan'"| AgentRevise["Teaching Agent: Revisi Rencana Belajar"]
        AgentRevise --> StudyPlan
    end

    subgraph FieldHub["3. Dasbor Field & Aktivitas Belajar"]
        StudyPlan -->|"Klik 'Konfirmasi Perencanaan'"| FieldDashboard["Dasbor Field: Roadmap, Radar Chart, Study Log"]
        GraphView -->|"Klik Area Field"| FieldDashboard
        GraphView -->|"Klik Node Catatan"| NoteEditor

        FieldDashboard -->|"Klik 'Buat Catatan'"| NoteEmpty["Catatan Baru & Panduan Subtopik AI"]
        NoteEmpty -->|"Discovery Learning: Baca Sumber Eksternal"| NoteEditor["Tulis / Ringkas Catatan Node (WYSIWYG)"]
        NoteEditor -->|"Mulai Blurting"| BlurtSession["Catatan Blurt Sementara (Active Recall)"]
        BlurtSession -->|"Kirim Blurt"| BlurtEval["Evaluation Agent: Nilai Blurt & Beri Feedback"]

        FieldDashboard -->|"Klik 'Latihan Soal'"| SelectNotesQ["Pilih Node Catatan Acuan"]
        SelectNotesQ --> GenQuestions["Evaluation Agent: Generate Soal ~~~question"]
        GenQuestions --> SolveQuestions["Kerjakan Soal Pilihan Ganda / Numerik / Studi Kasus"]
        SolveQuestions --> EvalQuestions["Evaluation Agent: Cek Jawaban & Penjelasan"]

        FieldDashboard -->|"Klik 'Latihan Coding'"| SelectNotesC["Pilih Node Catatan Acuan"]
        SelectNotesC --> GenCoding["Coding Agent: Buat Soal Coding & Test Case"]
        GenCoding --> SolveCoding["Tulis Solusi Kode"]
        SolveCoding --> EvalCoding["Coding Agent: Eksekusi Script Terminal & Review"]

        BlurtEval --> UpdatePerf["Update Performa: Radar Chart, Study Log, & Status Node di Graph View"]
        EvalQuestions --> UpdatePerf
        EvalCoding --> UpdatePerf
        UpdatePerf --> FieldDashboard
    end

    subgraph ProjectFlow["4. Project-Based Learning (Lintas Field)"]
        GraphView -->|"Buka / Buat Project"| ProjectSpec["Teaching Agent: Rekomendasi & Atur Spesifikasi Project"]
        FieldDashboard -->|"Implementasi Keilmuan"| ProjectSpec
        ProjectSpec --> ProjectWork["Pelajar Mengerjakan Proyek di projects/"]
        ProjectWork --> ProjectMentor["Teaching & Coding Agent: Panduan & Feedback Tanpa Buat Keseluruhan Proyek"]
        ProjectMentor --> UpdatePerf
    end
```

---

## 5. Spesifikasi Sintaks Markdown & Komponen Soal (`notebook-app/syntax.md`)

> *Catatan: sintaks bisa berubah selama proses development.*

### 5.1. Properti Catatan (`notes/**/*.md`)
```markdown
---
title: Judul
tags:
  - Field A
  - Field B
---
```

### 5.2. Sintaks Komponen Soal (`~~~question` / ```` ```question ````)
Menggunakan **YAML Code Block** (`~~~question` atau ```` ```question ````) agar terstruktur, mendukung Markdown, rumus `$LaTeX$`, dan blok kode multi-baris melalui operator `|`, serta memudahkan penambahan berbagai jenis input jawaban (`multiple_choice`, `numeric`, dll.) di dalam satu soal maupun soal tunggal:

**1. Soal Pilihan Ganda (`multiple_choice`)**
````markdown
~~~question
difficulty: 2
field: FieldA
prompt: |
  Pertanyaan (mendukung **Markdown**, rumus $LaTeX$, dan blok kode)
answers:
  - type: multiple_choice
    status: unanswered # unanswered | correct | incorrect | idontknow
    selected: null     # A | B | C | D | idontknow
    options:
      A: "Opt. A"
      B: "Opt. B"
      C: "Opt. C"
      D: "Opt. D"
    explanation: |
      Penjelasan jawaban (muncul/diisi setelah dijawab)
~~~
````

**2. Soal Jawaban Angka (`numeric`)**
````markdown
~~~question
difficulty: 2
field: FieldA
prompt: |
  Pertanyaan perhitungan matematika / teknik
answers:
  - type: numeric
    status: correct    # unanswered | correct | incorrect | idontknow
    hint: "Masukkan dalam satuan byte"
    value: 64
    explanation: |
      Penjelasan langkah perhitungan
~~~
````

**3. Soal Gabungan / Multi-Bagian (mudah diekstensi dengan jenis jawaban baru)**
````markdown
~~~question
difficulty: 3
field: FieldA
prompt: |
  Deskripsi studi kasus atau pertanyaan utama
answers:
  - type: multiple_choice
    status: correct
    selected: B
    options:
      A: "Opt. A"
      B: "Opt. B"
      C: "Opt. C"
      D: "Opt. D"
    explanation: |
      Penjelasan bagian pilihan ganda
  - type: numeric
    status: incorrect
    hint: "hint"
    value: 128
    explanation: |
      Penjelasan bagian perhitungan angka
~~~
````

---

## 6. Arsitektur AI: Agents, Skills, Tools, & Pengaturan

### 6.1. AI Agents (`.app/ai/agents/`)

| Agent | File Definisi Internal | Tanggung Jawab Utama |
| :--- | :--- | :--- |
| **Teaching Agent** | `TEACHING_AGENT.md` | Menyusun kurikulum/silabus dan *Roadmap* setara pendidikan perguruan tinggi, mengaitkan bidang ilmu dengan *Software Engineering*, melakukan *probing* awal, memandu *discovery learning*, serta merekomendasikan dan membimbing pengerjaan **Project**. |
| **Research Agent** | `RESEARCH_AGENT.md` | Meneliti setiap topik/materi secara mendalam, mencari referensi/bacaan eksternal yang kredibel (buku teks, dokumentasi, paper, video, atau file di `sources/`), serta memastikan kebenaran konten. |
| **Coding Agent** | `CODING_AGENT.md` | Merancang soal **Latihan Coding** (`practice/coding/`) beserta *test case*, mengeksekusi script terminal untuk verifikasi solusi, membuat aplikasi Streamlit interaktif bila diperlukan, serta memberikan *code review* dan panduan teknis pada **Project**. |
| **Evaluation Agent** | `EVALUATION_AGENT.md` | Men-generate soal latihan (`practice/questions/`) dan studi kasus (`practice/study_cases/`) berformat `~~~question` dari pilihan catatan, memeriksa jawaban secara akurat, menilai sesi **Blurting**, dan memperbarui *Radar Chart Performa Pelajar*. |

### 6.2. Sistem AI Skills (`.app/ai/skills/<nama-skill>/SKILL.md`)
- AI Agents dilengkapi kapabilitas modular melalui folder `.app/ai/skills/` (seperti `pseudocode/SKILL.md`, `interactive-design/SKILL.md`, dll.).
- Pengguna dapat melihat dan mengatur konfigurasi **Skills** melalui menu **Settings -> AI -> Skills**.

### 6.3. Lima AI Tools Utama (`notebook-app/app-spec.md`)
1. **Baca File (`read_file`):** Membaca file catatan (`notes/`), latihan (`practice/`), sumber referensi (`sources/`), proyek (`projects/`), dan konfigurasi (`.app/ai/`).
2. **Tulis File (`write_file`):** Menulis/memperbarui struktur silabus/roadmap, soal latihan (`~~~question`), boilerplate latihan coding, serta pembaruan status evaluasi di dalam Workspace.
3. **Pencarian Web (`web_search`):** Mencari silabus perguruan tinggi, referensi ilmiah, dokumentasi teknis, dan sumber belajar eksternal.
4. **Eksekusi Script Terminal (`execute_terminal_script`):** Menjalankan compiler, interpreter, atau *test runner* tergantung sistem operasi pengguna di dalam *working directory* yang terisolasi.
5. **Membuat Aplikasi Streamlit Sederhana (`create_streamlit_app`):** Membuat dan menjalankan aplikasi **Streamlit** sederhana untuk simulasi interaktif, eksplorasi konsep/data, atau demonstrasi visual bagi pelajar.

---

## 7. Standar Desain UI Profesional & Isolasi Data Internal (`notebook-app/ui.md`)

### 7.1. Prinsip Zero Internal-Data Exposure (UI Buta terhadap Data Internal)
Saat mengimplementasikan komponen Svelte di `src/renderer`:
1. **Dilarang Mengekspos Kode Spesifikasi (`FR-XX-XX`):**
   - Jangan pernah menampilkan string seperti `FR-01-01`, `FR-02-09`, `FR-03-14`, dll. di bagian mana pun dari UI (baik sebagai badge, subjudul, tooltip, label fitur, maupun log).
2. **Dilarang Mengekspos Nama Aset Wireframe & Path Internal:**
   - Jangan pernah menampilkan referensi gambar wireframe (`graph.png`, `ask.png`, `result.png`, dll.), path direktori tersembunyi (`.app/`), atau identifier internal agen (`TEACHING_AGENT.md`) secara mentah kepada pengguna akhir. Gunakan label yang ramah pengguna (mis. `"Tutor AI"`, `"Riset Referensi"`, `"Evaluator"`, `"Mentor Coding"`).
3. **Bersihkan Seluruh Komponen yang Sudah Terlanjur Terekspos:**
   - Jika ada komponen frontend eksisting yang masih memuat kode `FR-XX-XX` atau teks internal spesifikasi, AI Agent wajib segera menghapusnya dan menggantinya dengan copywriting UI yang natural dan profesional.

### 7.2. Design References, Theming, & Tipografi
- **Referensi Desain Utama:** **Obsidian**, **Zed**, dan **JetBrains IDE**.
  - Karakteristik utama yang wajib diterapkan: layout berbasis *dockable/collapsible panes* dengan pemisah `1px` yang halus, *titlebar/tabbar* yang menyatu rapi dengan window, kepadatan informasi (*information density*) yang proporsional, *focus ring* dan *hover state* yang lembut, penggunaan badge/pill dengan *low-opacity background*, serta kontras tipografi yang nyaman untuk sesi belajar panjang.
- **Default Theme:** **Atom One Dark** / **Atom One Light** (`notebook-app/_assets/theme-reference/`).
- **Tipografi (`font-list`):**
  - Gunakan daftar font yang terinstal dalam sistem operasi user.
  - **Sans Serif (`font-sans`):** Default ke **`Roboto`**.
  - **Monospace (`font-mono`):** Default ke **`Cascadia Code`**.

| Token Semantik | Atom One Dark | Atom One Light | Penggunaan Utama |
| :--- | :--- | :--- | :--- |
| **Background Primary** | `#282C34` | `#FAFAFA` | Area kerja utama (Graph canvas, editor catatan, halaman latihan, dasbor topik) |
| **Background Secondary** | `#21252B` | `#EAEAEB` | Titlebar, Activity Rail, Sidebar (`File Tree` & `Topik`), tab bar tidak aktif |
| **Surface / Card / Elevated** | `#2C313A` / `#323842` | `#E5E5E6` / `#DBDBDC` | Kartu komponen soal, floating prompt bar, popover filter/sort, modal dialog |
| **Border / Subtle Divider** | `#181A1F` / `#3E4451` | `#D3D4D5` / `#E5E5E6` | Garis pemisah antar-pane `1px`, border kartu tipis (`border-white/10` atau `#3E4451`) |
| **Text Primary** | `#ABB2BF` | `#383A42` | Teks utama catatan, judul halaman, pertanyaan soal |
| **Text Secondary / Muted** | `#5C6370` | `#A0A1A7` / `#696C77` | Metadata properti, breadcrumb, status subagent, placeholder input, hint |
| **Accent Blue (Primary)** | `#61AFEF` | `#4078F2` | Aksen interaktif utama, indikator aktif di sidebar/tab, aura klaster Field |
| **Accent Green (Success)** | `#98C379` | `#50A14F` | Evaluasi jawaban benar, status penguasaan `MAHIR`, kesulitan rendah |
| **Accent Red (Danger/Error)** | `#E06C75` | `#E45649` | Evaluasi jawaban salah, kesulitan tinggi, alert kegagalan AI |
| **Accent Yellow / Orange** | `#E5C07B` / `#D19A66` | `#C18401` / `#986801` | Kesulitan menengah, status penguasaan sedang, peringatan limit API |
| **Accent Purple / Cyan** | `#C678DD` / `#56B6C2` | `#A626A4` / `#0184BC` | Indikator AI/Agent, badge kategori/bahasa pemrograman, elemen kode |

### 7.3. Aturan Transformasi Wireframe ke UI Profesional (Anti-Halusinasi Wireframe)
AI Agent **dilarang keras menyalin tampilan mentah wireframe**. Gunakan tabel transformasi berikut saat membangun setiap komponen UI:

| Area Fitur | Apa yang Terlihat di Wireframe Kasar (JANGAN DITIRU MENTAH) | Implementasi UI Profesional yang Wajib Dibuat (Gaya Obsidian / Zed / JetBrains) |
| :--- | :--- | :--- |
| **1. Welcome & Career Templates** | Kotak-kotak besar bergaris hitam tebal dengan teks placeholder `"Deskripsi 1 kalimat - teks teks teks"` dan daftar path teks polos. | Buat *Welcome Screen* elegan bergaya Zed/JetBrains Toolbox: kartu kompak dengan background `Surface`, border halus `1px`, ikon vektor **Lucide** yang rapi, deskripsi nyata untuk ke-5 **SE Career Learning Path** (*Backend Engineer*, *DevOps*, *Quantitative Developer*, *AI Engineer*, *Game Developer*), serta daftar *Recent Workspaces* interaktif dengan ikon folder, path monospaced, dan waktu terakhir dibuka. |
| **2. Activity Rail & Dual Sidebar** | Kotak-kotak tabel kaku bertuliskan `"File Tree"` besar di tengah atau kotak `"Nama Topik 2"` dengan garis hitam tebal. | Buat *Activity Bar* kiri ramping (`40px–48px`) bergaya VS Code/Obsidian/JetBrains dengan ikon Lucide + tooltip halus (`Buka Pohon Folder`, `Menu Bidang`, `Catatan Baru`, `Latihan`). Panel sidebar `File Tree` dan `Topik` menggunakan *tree/list item* kompak (`py-1.5 px-2.5 rounded-md`), indikator aktif `2px` berwarna `Accent Blue`, serta *resize sash* `1px` yang menyala saat di-hover. |
| **3. Graph View & Floating Prompt Bar** | Kanvas putih dengan bulatan abu-abu sederhana dan kotak input persegi panjang polos di bawah. | Buat kanvas graf interaktif gelap/terang sesuai tema Atom One dengan *radial gradient* lembut untuk klaster Field, animasi fisika `d3-force` yang mulus, kartu *popover hover* bergaya *glassmorphism / elevated card* dengan badge status penguasaan, serta *Floating AI Command Bar* modern di bagian bawah yang menyatukan input topik, *selector pill* model AI, dan *thinking level dropdown* di dalam satu kesatuan container yang rapi. |
| **4. AI Chat & Probing** | Teks `"Teks Prompt User"` di dalam kotak hitam melayang di tengah ruang kosong dan kotak opsi bertumpuk yang kaku. | Buat antarmuka *AI Probing & Chat* terstruktur bergaya Zed Assistant / Claude UI: *message bubble* user yang rapi, *collapsible reasoning/activity steps* dengan spinner/ikon status (`Menjelajahi web...`, `Membuat rencana pembelajaran...`), serta kartu interaktif untuk pertanyaan *probing* 5–10 soal dasar maupun pilihan preferensi (lengkap dengan *keyboard shortcut badge* `A`/`B`/`C`, state *selected/hover* yang jelas, opsi *Saya tidak tau*, dan input *custom response* yang menyatu). |
| **5. Dasbor Topik/Field & Roadmap** | Tiga tombol panjang bergaris hitam bertumpuk vertikal di atas satu kotak kosong besar `"Radar Chart Performa Pelajar"`, serta gambar screenshot `roadmap.sh` yang ditempel langsung. | Buat *Field Dashboard* profesional dengan *header bar* (judul Field, deskripsi singkat kaitan dengan SE, tombol `Buka Chat AI`), *action toolbar/cards* yang proporsional (`Buka Roadmap`, `Latihan Topik`, `Tambahkan Sumber`, `Buat Catatan`), serta grid metrik yang menampilkan *Radar Chart* (`plotly.js`), ringkasan penguasaan subtopik, dan aktivitas terakhir. Untuk **Roadmap**, **jangan menempel gambar statis `roadmap.sh`**—render grafik/pohon kurikulum interaktif menggunakan komponen aplikasi (node berstatus *Recommended / Alternative / Completed* dengan warna tema Atom One yang dapat diklik untuk membuka/membuat catatan). |
| **6. Katalog Latihan & Komponen Soal** | Tabel dengan garis-garis abu-abu kosong dan kartu soal dengan border bulat hitam tebal serta kotak hijau/merah terang yang mentah. | Buat halaman katalog latihan bergaya LeetCode/Linear modern dengan *toolbar* pencarian, *multi-filter popover builder*, *sort dropdown*, dan *progress bar/ring* `X/Y Terselesaikan`. Untuk komponen `~~~question`, gunakan kartu `Surface` dengan *header bar* berisi *pill badge* kesulitan & topik, opsi radio/button interaktif dengan transisi halus, serta *explanation callout* bertema Atom One (background `Accent Green/Red` dengan opasitas `10%–15%` dan border kiri/tipis yang elegan, bukan blok warna neon menyolok). |
| **7. Editor Catatan & Settings** | Halaman putih polos dengan teks `"Topik    Nama_Topik"` dan modal pengaturan dengan tombol sidebar berbentuk kapsul bergaris hitam tebal. | Buat editor catatan WYSIWYG bergaya Obsidian: *tab bar* dokumen di atas, *inline title* yang bersih, *property pills/tags* interaktif di bawah judul, dan *typography prose* yang nyaman dibaca. Untuk **Settings**, gunakan modal ber-layout split-pane bergaya Obsidian/JetBrains dengan navigasi kiri yang bersih (`General`, `Appearance`, `AI`), *form controls* modern, pengaturan font sistem (`font-list`), konfigurasi provider Cloud/Local AI, dan manajemen `Skills`. |

---

## 8. Aturan Modular Proyek (`.rules/`)

Aturan detail proyek ini dibagi ke dalam direktori [`.rules/`](./.rules/) agar selalu selaras dengan `notebook-app/app-spec.md`, `notebook-app/syntax.md`, `notebook-app/ui.md`, dan `notebook-app/functional-requirements.md`:
- [`.rules/01-architecture-and-workspace.md`](./.rules/01-architecture-and-workspace.md) — Arsitektur Electron + Electron Vite + Svelte + Tailwind, struktur Workspace (`notebook-app/syntax.md`), isolasi metadata internal dari UI, deteksi font sistem (`font-list`), integrasi Cloud & Local AI (`Ollama` / `llama.cpp`), serta keamanan eksekusi 5 AI Tools (termasuk Streamlit).
- [`.rules/02-ui-ux-and-design-system.md`](./.rules/02-ui-ux-and-design-system.md) — **Larangan Eksposur Kode `FR-XX-XX` & Data Internal di Frontend**, **Pedoman Anti-Halusinasi Wireframe**, standar UI profesional bergaya Obsidian/Zed/JetBrains IDE, tema Atom One Dark/Light, font sistem (default Roboto & Cascadia Code), serta aturan desain komponen untuk setiap alur layar.
- [`.rules/03-markdown-and-content-rendering.md`](./.rules/03-markdown-and-content-rendering.md) — Pipeline `markdown-it`, editor WYSIWYG, KaTeX, Plotly, model 3D, frontmatter catatan, dan parser komponen soal berbasis YAML Code Block (`~~~question`).
- [`.rules/04-ai-agents-skills-and-tools.md`](./.rules/04-ai-agents-skills-and-tools.md) — Orkestrasi AI Agents (`TEACHING`, `RESEARCH`, `CODING`, `EVALUATION`), struktur `SKILL.md` di `.app/ai/skills/`, spesifikasi 5 AI Tools (termasuk pembuatan aplikasi Streamlit sederhana), dukungan AI lokal, serta kebijakan transparansi mutlak tanpa fallback diam-diam.

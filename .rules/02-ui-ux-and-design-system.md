# Rule 02: UI/UX, Design System, & Transformasi Wireframe ke UI Profesional

> Mengacu pada [`notebook-app/ui.md`](../notebook-app/ui.md), [`notebook-app/app-spec.md`](../notebook-app/app-spec.md), dan [`notebook-app/syntax.md`](../notebook-app/syntax.md).

## 1. Aturan Kritis: Isolasi Data Internal Sistem & Larangan Meniru Wireframe Mentah

> [!CAUTION]
> **A. APLIKASI FRONTEND WAJIB BUTA TERHADAP DATA INTERNAL SISTEM & KODE REQUIREMENT (`FR-XX-XX`)**
> Kode seperti `FR-01-01`, `FR-02-05`, `FR-03-14`, nama file wireframe (`graph.png`, `ask.png`, `latihan.png`), atau nama dokumen internal (`TEACHING_AGENT.md`, `app-spec.md`) di dalam dokumentasi proyek **HANYA** ditujukan untuk referensi internal developer/AI Coding Agent.
> - **DILARANG KERAS** menuliskan kode `FR-XX-XX` di bagian mana pun pada kode frontend yang dirender ke user (judul halaman, subtitle, badge, tombol, tooltip, placeholder, deskripsi fitur, toast notification, empty state, maupun pesan error).
> - **DILARANG KERAS** menampilkan nama file internal (`.app/`, `settings.json`, `RESEARCH_AGENT.md`, `~~~question`), nama file referensi wireframe (`probing/soal_empty.png`, `result.png`), atau istilah teknis spesifikasi internal ke layar pengguna.
> - Jika ditemukan komponen Svelte eksisting yang menampilkan kode `FR-XX-XX` atau metadata spesifikasi internal, AI Agent **WAJIB segera menghapusnya** dan menggantinya dengan teks antarmuka yang bersih, natural, dan berorientasi pada pengguna akhir.
>
> **B. LARANGAN MENIRU WIREFRAME SECARA MENTAH-MENTAH (ANTI-WIREFRAME HALLUCINATION)**
> Seluruh gambar di dalam `notebook-app/_assets/wireframe/` dibuat hanya sebagai **sketsa konseptual kasar (low-fidelity layout)** untuk mengilustrasikan keberadaan fitur dan alur interaksi.
> **AI Coding Agent DILARANG KERAS meniru gaya visual mentah dari gambar wireframe tersebut!**

### Larangan Mutlak saat Membangun UI:
1. **Jangan Ekspos Artefak Spesifikasi / Developer:**
   - Jangan pernah ada badge/label seperti `"Editor WYSIWYG (FR-02-09)"`, `"Blurting (FR-02-05)"`, `"Buat Workspace (FR-02-01)"`, atau `"Evaluation Agent (FR-03-09)"` di UI. Gunakan label produk yang bersih seperti `"Catatan"`, `"Mulai Blurting"`, `"Buat Workspace"`, atau `"Evaluasi Jawaban"`.
2. **Jangan Gunakan Gaya Gambar Sketsa / Kotak Kaku:**
   - Dilarang menggunakan latar belakang putih polos (`#FFFFFF`) dengan border hitam tebal (`2px solid #000000`) atau kapsul tombol bergaris hitam kaku seperti pada gambar wireframe.
   - Dilarang membiarkan ruang kosong yang tidak proporsional (seperti satu tombol panjang di atas satu kotak kosong raksasa).
3. **Jangan Salin Teks Placeholder atau Artefak Sampel dari Wireframe:**
   - Dilarang menulis teks mentah dari wireframe seperti `"Deskripsi 1 kalimat - teks teks teks"`, `"Teks Prompt User"`, `"Nama Topik 2"`, `"Deksripsi"` (typo pada wireframe), atau `"Isi jawaban kamu"` pada textarea konteks impor file.
   - Dilarang menyalin item filter terkunci milik LeetCode (`Companies` dengan gembok, `Frequency`, `Contest Point`) dari tangkapan layar referensi di `filter_and_sort+ref.png`—ambil **konsep UI filter & sort-nya**, lalu sesuaikan opsinya dengan domain aplikasi ini (`Status`, `Kesulitan / Difficulty`, `Bidang / Topics`, `Bahasa Pemrograman / Language`).
   - Dilarang menampilkan gambar tangkapan layar statis `roadmap.sh` seperti pada `roadmap.png` (di pojok gambar sudah tertulis *"Catatan: Gambar Roadmap hanya sampel contoh"*). Roadmap harus di-render secara dinamis dan interaktif menggunakan komponen aplikasi sesuai tema **Atom One**.
4. **Wajib Menerapkan Estetika Aplikasi Desktop Profesional:**
   - Seluruh halaman dan komponen wajib dirancang dengan standar kualitas visual **Obsidian**, **Zed**, dan **JetBrains IDE**.

---

## 2. Sistem Desain: Theming, Tipografi, & Prinsip Visual (`notebook-app/ui.md`)

### 2.1. Theming (Default: Atom One Dark & Atom One Light)
Seluruh komponen Svelte wajib menggunakan token warna semantik dari tema **Atom One Dark** dan **Atom One Light** (`notebook-app/_assets/theme-reference/`):
- **Dark Mode:**
  - `bg-primary`: `#282C34` (Area kerja utama: editor, kanvas graf, dasbor, halaman latihan)
  - `bg-secondary`: `#21252B` (Titlebar, Activity Rail, Sidebar `File Tree` & `Topik`, header tabel)
  - `bg-surface` / `bg-elevated`: `#2C313A` / `#323842` (Kartu soal, floating bar, modal, popover, hover state)
  - `border-subtle`: `#181A1F` / `#3E4451` (Garis pemisah panel `1px`, border kartu halus)
  - `text-primary`: `#ABB2BF`, `text-muted`: `#5C6370`
- **Light Mode:**
  - `bg-primary`: `#FAFAFA`, `bg-secondary`: `#EAEAEB`, `bg-surface`: `#E5E5E6` / `#DBDBDC`, `border-subtle`: `#D3D4D5`, `text-primary`: `#383A42`, `text-muted`: `#A0A1A7` / `#696C77`
- **Semantic Accents (Dark / Light):**
  - **Blue (Primary / Active / Field Aura):** `#61AFEF` / `#4078F2`
  - **Green (Success / Correct / Status `MAHIR` / Easy):** `#98C379` / `#50A14F`
  - **Red (Danger / Wrong / Error / Hard):** `#E06C75` / `#E45649`
  - **Yellow & Orange (Warning / Medium Mastery / Medium Difficulty):** `#E5C07B` & `#D19A66` / `#C18401` & `#986801`
  - **Purple (AI Indicator / Recommended Node):** `#C678DD` / `#A626A4`
  - **Cyan (Category Tag / Language Badge):** `#56B6C2` / `#0184BC`

### 2.2. Tipografi Sistem (`font-list`) & Ikonografi
- **System Fonts:** Gunakan font yang terinstal pada sistem operasi user melalui library **`font-list`**.
  - **Sans Serif (`font-sans`):** Default ke **`Roboto`** (dengan fallback sistem `Inter, system-ui, sans-serif`).
  - **Monospace (`font-mono`):** Default ke **`Cascadia Code`** (dengan fallback `JetBrains Mono, Fira Code, monospace`).
- **Ikon:** Gunakan **Lucide Icon** (<https://lucide.dev>) dengan ukuran proporsional (`16px`–`18px` untuk UI umum, `20px` untuk Activity Rail) dan `stroke-width: 1.75` atau `2`.

### 2.3. Standar Ergonomi & Polish Bergaya Obsidian / Zed / JetBrains IDE
- **Border & Dividers:** Gunakan border `1px` yang tipis dan halus (`border-[#3E4451]/60` di Dark Mode atau `border-[#D3D4D5]` di Light Mode). Gunakan *pane splitters* `1px` yang berubah warna menjadi `Accent Blue` saat di-drag/hover.
- **Corner Radius:** Gunakan radius yang konsisten dan modern (`rounded-md` `6px` untuk tombol/input/item sidebar, `rounded-lg` `8px` untuk kartu/popover, dan `rounded-xl` `12px` untuk modal/floating bar).
- **Badges & Callouts:** Untuk badge kesulitan, tag topik, dan kotak penjelasan jawaban benar/salah, gunakan *tinted surface* (warna aksen dengan opasitas `12%–15%`, border `1px` warna aksen opasitas `30%`, dan teks warna aksen)—bukan blok warna solid menyolok.

---

## 3. Spesifikasi UI Profesional untuk Setiap Layar & Komponen

### 3.1. App Shell, Titlebar, Activity Rail, & Dual Sidebar
- **Custom Titlebar & Tab Bar:**
  - Terintegrasi rapi di bagian atas window: menampilkan tombol menu aplikasi, badge/nama Workspace aktif, barisan tab dokumen terbuka (dengan ikon sesuai tipe tab: graf, catatan `.md`, dasbor topik, roadmap, atau latihan), serta tombol window controls (`minimize`, `maximize`, `close`).
- **Left Activity Rail:**
  - Bar vertikal sempit (`w-11` / `44px`) di sisi paling kiri dengan latar `bg-secondary` dan border kanan `1px`.
  - Berisi 4 tombol navigasi utama dengan indikator garis aktif di sisi kiri dan tooltip rapi saat di-hover:
    1. **`Buka Pohon Folder`** (ikon folder/file-tree) — toggle sidebar **File Tree**.
    2. **`Menu Bidang`** (ikon layers/compass/book-open) — toggle sidebar **Topik / Field**.
    3. **`Catatan Baru`** (ikon file-plus) — membuat catatan Markdown baru.
    4. **`Latihan`** (ikon code/check-square/dumbbell) — membuka halaman katalog **Latihan**.
  - Di bagian bawah Activity Rail dapat ditempatkan pintasan ke **Command Palette** (`Ctrl+P`) dan **Settings** (ikon gear).
- **Dual / Collapsible Sidebars (`File Tree` & `Topik`):**
  - Panel **`File Tree`** dan panel **`Topik`** dapat dibuka salah satu maupun berdampingan.
  - Setiap panel memiliki *section header* kompak (`text-xs font-semibold uppercase tracking-wider text-muted`) dan daftar item yang rapi dengan *hover highlight* halus, *active indicator*, serta dukungan *drag-to-resize* dan *collapse*.

### 3.2. Welcome Screen & SE Career Learning Path
- Saat belum ada Workspace yang dibuka (atau saat membuka tab Home):
  - Tampilkan section **`Jelajahi Template`** (collapsible) yang menampilkan grid kartu profesional untuk ke-5 **SE Career Learning Path**:
    1. **Backend Engineer**
    2. **DevOps**
    3. **Quantitative Developer**
    4. **AI Engineer**
    5. **Game Developer**
  - Setiap kartu template dirancang elegan dengan ikon representatif, judul karir, deskripsi ringkas yang informatif mengenai cakupan bidang keilmuan SE yang dipelajari, dan efek hover elevasi halus.
  - Di bawahnya terdapat toolbar manajemen Workspace: input pencarian **`Cari Workspace`** dengan ikon search, tombol primary **`Workspace Baru`**, tombol secondary **`Buka Folder`**, serta daftar *Recent Workspaces* yang menampilkan nama workspace, path lengkap (`font-mono text-xs text-muted`), dan aksi cepat.

### 3.3. Graph View & Floating Field Prompt Bar
- **Interactive Mind Map Canvas (`d3-force`):**
  - Merender node catatan dan koneksi antar-konsep di atas kanvas `bg-primary` (dengan *subtle dot/grid pattern* opsional seperti Obsidian/Miro).
  - Klaster **Field** divisualisasikan sebagai area *hull / radial glow* lembut dengan label nama Field yang bersih.
  - **Node Hover State:** Mengarahkan kursor ke sebuah node menyorot node tersebut beserta node & garis ketetanggaannya, meredupkan node lain secara halus (`opacity-30`), dan menampilkan *floating popover card* berisi judul node, tag Field, serta *status pill* **`Penguasaan Materi`** (mis. `MAHIR` dengan warna `Accent Green`).
- **Floating AI Field Creation Bar:**
  - Di bagian bawah tengah Graph View terdapat *floating command bar* (`bg-surface/95 backdrop-blur border border-subtle shadow-xl rounded-xl`) yang menyatukan:
    - Input teks **`Buat Bidang yang ingin dipelajari...`** beserta tombol kirim/sparkle AI.
    - Baris kontrol bawah/samping yang terintegrasi untuk memilih **Model AI** (mis. `Gemini 2.5 Flash` / `Claude Sonnet` / `Ollama`) dan **Thinking Budget / Level** (`Low`, `Medium`, `High`).

### 3.4. AI Chat, Probing Awal, & Klarifikasi Rencana Belajar
- Ketika pengguna membuat Field baru atau membuka panel **Chat AI**:
  - Gunakan tata letak percakapan modern (bukan kotak teks yang melayang acak di ruang kosong).
  - **AI Reasoning / Activity Steps:** Langkah kerja agen (`Menjelajahi web...`, `Mencari referensi kurikulum...`, `Membuat rencana pembelajaran...`) ditampilkan sebagai *collapsible status timeline* yang rapi dengan indikator loading/centang dan font monospaced/muted (tanpa mengekspos nama file internal seperti `RESEARCH_AGENT.md`).
  - **Interactive Probing & Clarification Card:**
    - Saat AI mengajukan pertanyaan klarifikasi preferensi (mis. bahasa pemrograman preferensi) maupun **5–10 soal probing dasar**, tampilkan dalam komponen kartu interaktif yang terstruktur:
      - Header pertanyaan yang jelas (disertai indikator progres soal `Soal 3 dari 7` saat sesi probing).
      - Daftar pilihan jawaban berbentuk *selectable option cards* (menampilkan badge huruf `A`/`B`/`C`/`D`, judul opsi, dan sub-deskripsi penjelasan singkat bila ada).
      - Opsi **`Saya tidak tau`** (untuk soal probing agar pelajar tidak menebak acak) atau kolom input **`Tulis pilihan custom...`** (untuk pertanyaan preferensi/tujuan belajar).
      - Footer bar yang menampilkan model AI aktif dan level thinking yang dapat diubah kapan saja.

### 3.5. Dasbor Topik/Field & Interactive Roadmap
- **Dasbor Topik / Field:**
  - Jangan membuat halaman kosong yang hanya berisi 3 tombol panjang dan 1 kotak besar. Rancang sebagai **Field Overview Dashboard** yang profesional:
    - **Header Area:** Menampilkan nama Field/Topik, breadcrumb/tag keterkaitan dengan *Software Engineering*, serta tombol aksi utama di kanan atas seperti **`Buka Chat AI`** dan **`Buat Catatan Baru`**.
    - **Quick Actions / Navigation Bar:** Deretan kartu aksi atau tombol toolbar berikon Lucide yang proporsional untuk:
      - **`Buka Roadmap`** (membuka peta kurikulum topik)
      - **`Latihan [Nama Topik]`** (membuka latihan terfilter untuk topik ini atau memicu dialog *Uji Diri* baru)
      - **`Tambahkan Sumber`** (membuka modal impor referensi)
    - **Analytics & Progress Grid:** Menampilkan panel **`Radar Chart Performa Pelajar`** (`plotly.js` dengan tema warna Atom One yang transparan/menyatu dengan kartu `bg-surface`), didampingi ringkasan progres penguasaan node catatan dan daftar sumber/aktivitas belajar terakhir di topik tersebut.
- **Interactive Roadmap Tab (`Roadmap [Nama_Topik]`):**
  - Dibuka di tab tersendiri dengan header yang memuat tombol **`Buka Chat AI`** dan legenda status.
  - Merender peta alur pembelajaran terstruktur secara interaktif (dengan node tahapan topik, cabang subtopik, dan indikator status seperti *Rekomendasi Utama*, *Opsi Alternatif*, *Sudah Dikuasai*, atau *Sedang Dipelajari*). Mengklik node pada roadmap memungkinkan pelajar melihat detail subtopik, referensi bacaan, atau langsung membuat/membuka catatan terkait.

### 3.6. Katalog Latihan (LeetCode-Style) & Alur Konfigurasi Uji Diri
- **Halaman Katalog Latihan:**
  - Header menampilkan judul (`Latihan Soal` / `Latihan Coding` / `Latihan Studi Kasus`), tombol untuk men-generate/mengimpor soal baru, serta indikator progres **`X/Y Terselesaikan`** dilengkapi *progress bar* visual.
  - **Control Toolbar:** Input pencarian **`Cari Soal...`**, tombol **Sort** (`⇅`), dan tombol **Filter** (`▽`).
  - **Popover Filter & Sort (Disesuaikan dengan Domain Aplikasi):**
    - *Filter Builder Popover:* Mendukung pencocokan `Match All / Any` berdasarkan kriteria aplikasi: **`Status`** (`Belum Dijawab`, `Dicoba`, `Selesai`), **`Kesulitan`** (`1`–`10`), **`Bidang / Topik`** (Field/Node), dan **`Bahasa Pemrograman`**, ditambah tombol `+ Tambah Filter` dan `Reset`.
    - *Sort Popover:* Mengurutkan berdasarkan `Default / Custom`, `Kesulitan`, `Skor / Penguasaan`, `ID Soal`, atau `Waktu Terakhir Dikerjakan`, serta toggle visibilitas `Tags`.
  - **Data Table:** Tabel modern bergaya Linear/LeetCode dengan header `Judul`, `Bidang` (berupa badge topik), `Bahasa Pmrgmn.` (badge monospaced), dan `Kesulitan` (badge warna sesuai level).
- **Modal Konfigurasi Uji Diri & Impor:**
  - **Pilih Jenis Uji Diri:** Dialog bersih dengan kartu pilihan interaktif antara **Latihan Sejumlah Soal** atau **Studi Kasus Mendalam**.
  - **Tentukan Tujuan Pemahaman:** Kartu opsi fokus pengujian beserta input tujuan kustom dan instruksi tambahan opsional.
  - **Slider Tingkat Kesulitan (1–10):** Komponen slider modern dengan transisi gradien halus dari mode **Normal (`1–5`)** (biru -> hijau -> kuning -> oranye) hingga mode **Masokis (`6–10`)** (ungu -> magenta -> merah gelap) beserta label deskriptif di setiap levelnya.
  - **Modal Impor Sumber / Soal:** Dropzone modern bergaris putus-putus halus (`border-dashed`) dengan ikon upload Lucide, tombol **`Jelajah File`**, dan textarea **`Tambahan Konteks / Instruksi`** dengan placeholder yang tepat (mis. *"Tambahkan konteks atau bagian bab yang ingin difokuskan..."*).

### 3.7. Komponen Soal Interaktif (`~~~question`), Editor Catatan WYSIWYG, & Settings
- **Komponen Soal Pilihan Ganda & Angka (`~~~question`):**
  - Dirancang sebagai kartu interaktif (`bg-surface border border-subtle rounded-lg p-5`):
    - **Header Kartu:** Menampilkan *pill badge* **`Kesulitan: X`** dan *pill badge* nama **`Bidang / Topik`**.
    - **Body Pertanyaan:** Merender teks Markdown, rumus **KaTeX**, dan blok kode dengan tipografi yang jelas.
    - **Input Jawaban:**
      - *Pilihan Ganda (`multiple_choice`):* Daftar tombol opsi dengan indikator huruf (`A`, `B`, `C`, `D`), state hover/active yang tegas, opsi **`Saya tidak tau`** dengan gaya *subtle/muted*, dan state disabled yang rapi setelah jawaban dikirim.
      - *Jawaban Angka (`numeric`):* Menampilkan petunjuk satuan/format (`hint`) dan *input field* monospaced yang bersih.
    - **Action & Feedback Callout:** Tombol **`Kirim Jawaban`** berikon *send*. Setelah dievaluasi, tampilkan panel **`Penjelasan`** dengan gaya *tinted callout* Atom One (hijau `#98C379` untuk benar, merah `#E06C75` untuk salah) lengkap dengan ikon *check-circle* / *x-circle* Lucide.
- **Editor Catatan WYSIWYG:**
  - Menampilkan judul dokumen yang bersih, baris properti metadata (`title`, `tags` / `Topik` berupa *interactive pills*), area penulisan WYSIWYG Markdown yang nyaman (seperti Obsidian Live Preview), serta akses cepat ke fitur **Blurting**.
- **Modal Settings:**
  - Menggunakan layout dua kolom bergaya Obsidian/JetBrains: sidebar kiri dengan input pencarian **`Cari Pengaturan...`** dan tab navigasi berikon (**`General`**, **`Appearance`**, **`AI`**), serta panel kanan dengan pengelompokan seksi yang rapi untuk memilih tema (**Atom One Dark/Light**), memilih font sistem (**`font-list`**), mengatur kredensial **LLM Provider** (Cloud & Local Ollama/llama.cpp), dan mengelola **AI Skills**.

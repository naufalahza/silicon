# Rule 02: UI/UX, Design System, & Standar Visual Profesional

> Mengacu pada [`notebook-app/ui.md`](../notebook-app/ui.md), [`notebook-app/app-spec.md`](../notebook-app/app-spec.md), dan source code terbaru di `src/renderer/src/`.
> *(Catatan dari `notebook-app/ui.md`: gambar di `notebook-app/_assets/wireframe/` sudah tua—jadikan **source code terbaru** dan aturan di dokumen ini sebagai acuan visual utama.)*

## 1. Aturan Kritis: Zero Internal-Data Exposure & Anti-Placeholder Wireframe

> [!CAUTION]
> **A. UI PENGGUNA WAJIB BUTA TERHADAP DATA INTERNAL SISTEM**
> - **DILARANG KERAS** merender kode Functional Requirement (`FR-01-01` s/d `FR-03-16`), nama file wireframe (`*.png`), path tersembunyi (`.silicon/`, `settings.json`), sintaks mentah (`~~~question`), atau identifier protokol/alat internal mentah (`oauth-personal`, `selectedNode.id`, `step.toolName` mentah) pada antarmuka pengguna (judul, badge, tombol, tooltip, placeholder, toast, atau pesan error).
> - Selalu petakan identifier internal ke label bahasa Indonesia yang natural dan ramah pengguna (mis. `oauth-personal` -> `"Akun Google"`, `web_search` -> `"Menjelajahi web..."`).
>
> **B. LARANGAN PLACEHOLDER WIREFRAME / SKELETON MENTAH DI UI PRODUKSI**
> - **DILARANG KERAS** membiarkan kotak kosong bergaris putus-putus atau teks placeholder mentah di UI produksi (contoh: kotak kosong `border-dashed`, atau teks `"Deskripsi 1 kalimat"`).
> - **DILARANG KERAS** meniru gaya sketsa kaku (border hitam tebal `2px solid black`, blok warna neon solid, atau menempelkan screenshot statis `roadmap.sh`).
> - Seluruh antarmuka wajib mempertahankan standar kualitas visual **Obsidian**, **Zed**, dan **JetBrains IDE**.

---

## 2. Sistem Desain: Theming (Atom One Dark & Light) & Tipografi

### 2.1. Token Warna Semantik (`src/renderer/src/app.css` & `tailwind.config.js`)
Seluruh komponen Svelte wajib menggunakan CSS Custom Properties dari `app.css` agar **Atom One Dark** (`html.dark`) dan **Atom One Light** (`:root`) selalu konsisten, memenuhi kontras aksesibilitas (WCAG AA), dan siap mendukung fitur **Kustomisasi Tema (CSS/JSON)** pada roadmap pengembangan `app-spec.md`:

| Token CSS | Atom One Dark | Atom One Light | Penggunaan Utama |
| :--- | :--- | :--- | :--- |
| `--bg-primary` | `#282C34` | `#FAFAFA` | Kanvas kerja utama (Graf Pemahaman, Editor, Roadmap, Practice) |
| `--bg-secondary` | `#21252B` | `#EAEAEB` | Titlebar, Activity Rail, Sidebar (`File Tree`, `AI Chat`, `Threads`), Tab bar |
| `--bg-surface` / `--bg-hover` | `#2C313A` / `#323842` | `#E5E5E6` / `#DBDBDC` | Kartu, popover, modal, tombol sekunder, hover state |
| `--border-color` | `#3E4451` / `#181A1F` | `#D3D4D5` | Pemisah pane `1px`, border kartu halus |
| `--text-primary` / `--text-secondary` / `--text-muted` | `#ABB2BF` / `#828997` / `#5C6370` | `#383A42` / `#696C77` / `#A0A1A7` | Teks utama, sublabel, metadata, placeholder |
| `--accent-blue` | `#61AFEF` | `#4078F2` | Aksen interaktif utama, tab aktif, focus ring |
| `--accent-green` | `#98C379` | `#50A14F` | Jawaban benar, status selesai/lulus, toast sukses |
| `--accent-red` | `#E06C75` | `#E45649` | Jawaban salah, error, aksi destruktif |
| `--accent-yellow` / `--accent-orange` | `#E5C07B` / `#D19A66` | `#C18401` / `#986801` | Peringatan, status dicoba, kesulitan menengah |
| `--accent-purple` / `--accent-cyan` | `#C678DD` / `#56B6C2` | `#A626A4` / `#0184BC` | Indikator AI/Skill, badge bahasa pemrograman |
| `--on-accent` *(wajib digunakan)* | `#21252B` | `#FFFFFF` | Teks di atas tombol `bg-[var(--accent-blue)]` / `--accent-red` / `--accent-cyan` |

- **Larangan Hardcode Warna Dark Mode:** Jangan menuliskan `text-[#21252B]` di atas tombol aksen (gagal kontras di Atom One Light `#4078F2`/`#E45649`) atau hex dark statis (`#E06C75`, `#9da5b4`, `#1c2026`) di komponen; gunakan variabel CSS semantik (`--on-accent`, `--accent-red`, `--bg-surface`, dll.) agar kompatibel penuh dengan Light Mode maupun tema kustom masa depan.

### 2.2. Tipografi (`notebook-app/ui.md`) & Ikonografi
- **Font Bawaan (Bundled variable `.woff2` + Sistem via `font-list`):**
  - **Sans Serif (`--font-sans`):** Default ke **`Segoe UI`** (fallback: `'Roboto', system-ui, -apple-system, sans-serif`).
  - **Monospace (`--font-mono`):** Default ke **`Consolas`** (fallback: `'Roboto Mono', monospace`; sesuai `notebook-app/ui.md` & `tailwind.config.js`). Pastikan `settingsService.js` dan `SettingsWindow.svelte` konsisten dengan default ini.
  - **Keamanan CSS Font:** Sanitasi/escape nama font sistem sebelum menyisipkannya ke `style.setProperty('--font-sans', ...)` atau inline `style=""` agar tanda kutip/semicolon tidak memicu CSS injection.
- **Ikon:** Gunakan **`lucide-svelte`** dengan ukuran proporsional (`14px`–`18px` UI umum, `20px` Activity Rail). Untuk SVG inline kustom (mis. `ProgrammingLanguageIcon.svelte`, aura klaster di `WorkspaceGraphView.svelte`), **wajib beri suffix ID unik per instance/hash** pada `<linearGradient>` / `<clipPath>` / `<defs>` agar tidak bertabrakan di DOM.

---

## 3. Spesifikasi Layar & Ergonomi Komponen Utama

1. **Welcome Screen (`App.svelte`):**
   - Menyediakan pencarian Workspace, tombol **`Workspace Baru`**, **`Buka`**, **`Setelan`**, dan daftar *Recent Workspaces* (path memakai `font-mono`).
   - *(Template Workspace / SE Career Learning Path saat ini masuk dalam Roadmap Pengembangan di `notebook-app/app-spec.md`.)*
   - Toast notifikasi wajib membedakan jenis pesan (sukses, peringatan, error) dengan ikon & warna semantik sesuai konteks (jangan selalu ikon centang hijau untuk error!).
2. **Workspace Shell, Unified Tab Bar, & Sidebars (`WorkspaceGraphView.svelte`):**
   - Custom titlebar frameless, left/right Activity Rails (`File Tree`, `Graf Pemahaman`, `Perpustakaan / Bidang`, `Latihan`, serta posisi dinamis `AI Chat` & `Threads`), panel dock yang dapat di-resize dan di-collapse, serta unified tab bar (`note`, `roadmap`, `skill`, `practice`, `practice-item`, `acp-registry`) + kanvas utama (`graph`, `field-menu`).
   - Aksi **"Muat ulang pohon folder"** hanya menyegarkan pohon file & data graf/roadmap—**dilarang** me-reset sesi tab/kamera yang sedang dibuka user.
   - Hormati pengaturan `general.confirmBeforeDelete` secara konsisten di seluruh alur hapus (catatan, folder, bidang, skill, latihan).
3. **Graf Pemahaman (`d3-force`) & Interactive Roadmap (`@xyflow/svelte`):**
   - **Graf Pemahaman (`WorkspaceGraphView.svelte`, `understandingGraph.js`, `UnderstandingGraphNodeCard.svelte`, `GraphFilterPopover`, `GraphGroupPopover`, `GraphSettingsPanel`):** Memvisualisasikan node topik **Roadmap** & jalur prasyarat berarah lintas Field dengan ukuran & cincin progres dinamis sesuai pencapaian belajar, mode pewarnaan (`Kelompok`/`Status Progres`/`Tingkat`), filter boolean rekursif atribut Roadmap, pengelompokan klaster PCA ellipse, HUD & kartu pratinjau hover non-blocking, serta klik-untuk-fokus langsung ke node Roadmap; klaster memakai radial gradient halus tanpa filter `feGaussianBlur` berat pada 60fps tick; gunakan `$state.raw` untuk `simNodes`/`simLinks` dan hindari `transition-all` pada garis `<line>` yang bergerak tiap frame.
   - **Field Roadmap (`FieldRoadmapView.svelte` & `RoadmapEditorInspector.svelte`):** Render pohon/DAG kurikulum interaktif menggunakan **Svelte Flow (`@xyflow/svelte`)** dengan dukungan mode baca & edit, grup terukur (`RoadmapGroupNode`), drawer detail subtopik (deskripsi Markdown+KaTeX, referensi, catatan terkait, latihan terkait), fokus node langsung dari Graf Pemahaman (`focusNodeRequest`), dan undo/konfirmasi untuk penghapusan node/edge.
4. **AI Chat, Probing, & ACP UI (`AiFieldCreationChat.svelte`, `AiChatComposer.svelte`, `AcpRegistryView.svelte`):**
   - Composer mendukung `@` mention (`field`, `folder`, `note`, `file`, `roadmap-node`) dan `/` slash-command skill dengan kursor multiline yang stabil.
   - Tampilkan *collapsible activity steps* berlabel ramah pengguna, kartu pertanyaan/probing interaktif (pilihan + "Saya belum tahu" + opsi kustom), kartu persetujuan izin ACP, dan banner error transparan (dengan tombol Coba Lagi / Buka Setelan AI / Login Google).
   - Validasi URL ikon agen eksternal (`AcpAgentIcon.svelte`) agar hanya memuat `https:` (menolak `file:` / skema tak dikenal).
5. **Practice Hub & Solvers (`PracticeHubView.svelte`, `QuestionPracticeSolver.svelte`, `CodingPracticeWorkspace.svelte`):**
   - **Katalog Latihan:** Tab kategori (`Latihan Soal`, `Latihan Coding`), pencarian, multi-rule filter builder (mencakup seluruh tingkat kesulitan **1–10**, dikelompokkan Normal 1–5 & Lanjutan/Masokis 6–10), sort, dan pelacakan status/skor.
   - **Solver Latihan Soal:** Tampilkan status akurat untuk soal tunggal maupun multi-lapis `sub_questions` (pastikan soal tunggal benar menampilkan `"Selesai"` / `"Benar"`, bukan `"Belum Dijawab"`), pertahankan urutan opsi pilihan ganda (default 5 opsi `A`–`E`, atau 2 opsi untuk Benar/Salah), jaga draft belum terkirim agar tidak hilang tanpa peringatan, dan siapkan ruang proses pengerjaan yang mendukung teks (serta lampiran gambar saat diaktifkan sesuai `app-spec.md`).
   - **Coding Practice Workspace:** Split pane deskripsi + **Monaco Editor** + test console, mode `implementation` (LeetCode) dan `debugging` (2 tahap: identifikasi bug -> buka editor perbaikan), mode bahasa `restricted` vs `free`, serta AI Code Review.
6. **Settings Window (`SettingsWindow.svelte`):**
   - Jendela terpisah (`?window=settings`) dengan pencarian global pengaturan dan tab (`General`, `Appearance`, `Editor`, `Code Editor`, `Hotkeys`, `AI` -> `LLM Providers`, `External Agents / ACP`, `AI Skills`).

---

## 4. Aksesibilitas, Kontrol Input, & Keyboard Ergonomics

- **Standar Default `textarea` (`resize: none;`):** Secara default, **seluruh elemen `<textarea>` wajib memiliki `resize: none;`** (dilarang membiarkan *resize handle* bawaan browser). Jika input membutuhkan perluasan vertikal, gunakan pertumbuhan otomatis berbasis baris teks hingga batas maksimal (`maxRows`, mis. `15` untuk AI prompt, `10` untuk teks soal dan proses berpikir) lalu tampilkan scrollbar (`overflow-y: auto`).
- **Separator Resize Tak Terlihat (Zero-Gap Split Resizer):** Handle resize antar panel **dilarang** memakan lebar/tinggi layout (`w-1`, `h-2`, dsb.) di dalam `flex` karena menciptakan sela-sela kosong di tengah. Gunakan pembungkus `relative w-0 shrink-0` (atau `h-0` untuk pemisah horizontal) dengan `<button>` hit-target absolut transparan (`absolute inset-y-0 -left-1 w-2` / `absolute inset-x-0 -top-1 h-2`). Dalam keadaan diam hanya border `1px` milik panel yang terlihat; garis aksen tipis (`2px` `--accent-blue`) hanya muncul saat hover atau sedang diseret.
- **Preservasi Arah & Rentang Seleksi Editor (`Ctrl+Shift+Arrow`):** Pada seluruh editor Markdown berbasis `contenteditable` (`LiveMarkdownEditor`, `EditorSourceSurface`, `AiChatComposer`), setiap helper pembacaan/pemulihan seleksi **wajib** mempertahankan `start`, `end`, dan arah seleksi (`forward` / `backward` berdasarkan posisi `anchor` vs `focus`), lalu memulihkannya dengan `Selection.setBaseAndExtent(anchor, focus)` agar seleksi mundur (`Ctrl+Shift+ArrowLeft`, dsb.) tetap meluas dengan benar dan tidak pernah kolaps atau terbalik arah.
- **Preservasi Posisi Kursor Saat Blur/Focus:** Editor `contenteditable` yang me-render ulang DOM saat `blur` **wajib** menyimpan `(start, end, direction)` *sebelum* mengganti node DOM dan memulihkannya saat `focus` yang bukan berasal dari klik pointer (`!isPointerDown`), sehingga berpindah aplikasi lalu kembali tidak pernah melempar kursor ke awal teks (`offset 0`).
- Jangan pernah memasang `focus:outline-none` tanpa pengganti `focus-visible:ring-1 focus-visible:ring-[var(--accent-blue)]`.
- Jangan menaruh elemen interaktif di dalam elemen interaktif (`<button>` di dalam `<button>` atau `role="tab"`).
- Setiap elemen `role="button"` non-native wajib menangani tombol **`Enter` dan `Space`**.
- Pastikan semua shortcut kustom melewati registry `src/renderer/src/lib/hotkeys.js` (hindari duplikasi handler `Ctrl+S` yang menyebabkan double save).

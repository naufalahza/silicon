# Rule 01: Architecture, Workspace Structure, & Electron Security

> Mengacu pada [`notebook-app/app-spec.md`](../notebook-app/app-spec.md), [`notebook-app/syntax.md`](../notebook-app/syntax.md), dan [`notebook-app/functional-requirements.md`](../notebook-app/functional-requirements.md).

## 1. Tech Stack & Pemisahan Layer Electron (Electron Vite + Svelte)
- **Framework & Library Utama (`notebook-app/app-spec.md`):**
  - **Electron** & **Electron Vite** (`electron-vite`)
  - **Svelte** (Renderer UI)
  - **Tailwind CSS**
  - **`markdown-it`**
  - **Lucide Icon** (<https://lucide.dev>)
  - **`plotly.js`** (<https://plotly.com/javascript/>)
  - **KaTeX** (<https://katex.org/>)
  - **`d3-force`** (<https://d3js.org/d3-force>)
  - **Pele** (<https://pele.run/>)
  - **`font-list`** (deteksi daftar font yang terinstal pada sistem operasi user)
- **Main Process (`electron/main` / `src/main`):**
  - Bertanggung jawab penuh atas operasi I/O sistem file lokal pada direktori **Workspace**, termasuk pengindeksan catatan di `notes/`, item latihan di `practice/`, proyek di `projects/`, dan sumber belajar di `sources/`.
  - Memuat daftar font yang terinstal pada sistem operasi user menggunakan **`font-list`** agar user dapat memilih font sistem di pengaturan tampilan (`Sans Serif` default ke **Roboto**, `Monospace` default ke **Cascadia Code**).
  - Mengelola eksekusi **5 AI Tools** (`read_file`, `write_file`, `web_search`, `execute_terminal_script`, dan `create_streamlit_app`) serta komunikasi ke API LLM Provider:
    - **Cloud Providers:** **Anthropic**, **OpenAI**, dan **Google**.
    - **Local AI Providers:** **Ollama** dan **llama.cpp (`llama.app`)** melalui endpoint HTTP lokal.
  - **Pilihan Model AI per Aspek:** Menyediakan fleksibilitas pemilihan model spesifik dan level/budget *thinking* pada setiap aspek penggunaan AI.
  - **Kebijakan Transparansi AI & Larangan Fallback Diam-diam:**
    - Main Process **DILARANG KERAS** menggunakan bank soal lokal offline atau jawaban evaluasi palsu/hardcoded saat AI mengalami kegagalan.
    - Jika koneksi gagal, API Key belum diisi, limit kuota tercapai (429), server Ollama/llama.cpp offline, atau format output invalid, sistem **WAJIB** melempar pesan error yang jujur dan mudah dipahami pengguna (tanpa menampilkan kode internal seperti `FR-03-04` atau stack trace mentah).
  - Menyimpan kredensial/API Key provider AI secara terenkripsi di penyimpanan internal aplikasi (`safeStorage` / `app.getPath('userData')`), bukan di dalam file workspace yang terekspos ke Git.
  - Memberikan peringatan ketika mencapai limit penggunaan AI provider.
- **Preload Script (`electron/preload` / `src/preload`):**
  - Wajib menggunakan `contextBridge.exposeInMainWorld` dengan `contextIsolation: true` dan `nodeIntegration: false`.
  - Hanya mengekspos channel IPC yang tervalidasi (workspace CRUD, career template initializer, system font query via `font-list`, file tree watcher, practice indexer, AI agent/chat invocation, terminal test runner, Streamlit process manager, dan window controls).
- **Renderer Process (`src/renderer` — Svelte):**
  - Dibangun dengan komponen **Svelte** dan **Tailwind CSS**.
  - Tidak boleh memanggil modul Node.js (`fs`, `child_process`, `path`) secara langsung.
  - **Isolasi Metadata Internal Sistem:** Renderer Process yang dilihat oleh pengguna akhir **WAJIB BUTA (blind) terhadap data internal pengembangan sistem**. Dilarang keras menampilkan kode Functional Requirement (`FR-01-01`, `FR-02-05`, `FR-03-16`, dst.), nama file gambar wireframe (`graph.png`, `ask.png`, dll.), struktur folder internal `.app/`, atau nama file konfigurasi internal (`TEACHING_AGENT.md`, `settings.json`) di dalam teks UI, tooltip, badge, placeholder, maupun pesan status.

## 2. Struktur Standar Direktori Workspace (`notebook-app/syntax.md`)
Saat aplikasi menginisialisasi Workspace baru atau membuka folder yang sudah ada menjadi Workspace, pastikan struktur direktori berikut tersedia dan terjaga:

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

*(Catatan: Direktori `.app/ai/agents/` juga mendukung `EVALUATION_AGENT.md` untuk tugas penilaian soal dan blurting sesuai diagram User Flow di `notebook-app/syntax.md`).*

## 3. Aturan Sidebar & Filter File Tree
- Direktori `.app/` (beserta seluruh file konfigurasi internal di dalamnya) **tidak boleh terbaca/ditampilkan** pada komponen *File Tree Sidebar* di kiri layar maupun pada hasil pencarian file pengguna.
- Sidebar di sebelah kiri terdiri dari **Activity Rail** (`Buka Pohon Folder`, `Menu Bidang`, `Catatan Baru`, `Latihan`) yang dapat membuka panel **`File Tree`** dan/atau panel **`Topik`** (*Menu Bidang*) secara terpisah maupun berdampingan, serta mendukung fitur **resize** dan **collapse**.

## 4. Keamanan Eksekusi Script Terminal & Aplikasi Streamlit (`notebook-app/app-spec.md`)
- **Eksekusi Script Terminal (`execute_terminal_script`):**
  - Wajib menyesuaikan sistem operasi pengguna (`powershell`/`cmd` di Windows, `bash`/`sh` di Linux/macOS).
  - Batasi `cwd` (working directory) hanya di dalam subdirektori `practice/coding/`, `projects/`, atau direktori sandbox di dalam Workspace aktif.
  - Terapkan *execution timeout* dan batasi ukuran buffer stdout/stderr.
- **Pembuatan Aplikasi Streamlit Sederhana (`create_streamlit_app`):**
  - Simpan script Streamlit yang di-generate oleh AI di dalam subdirektori khusus di Workspace (mis. di dalam `projects/` atau `.app/streamlit/`).
  - Jalankan proses `streamlit run` sebagai child process terkelola yang otomatis dihentikan (*cleanup*) ketika tab/aplikasi ditutup.

> [← 01 — Arsitektur Electron](./01-architecture-and-shell.md) · **02 — Workspace & Graf Pemahaman** · [Berikutnya: 03 — Catatan Markdown & Pipeline →](./03-notes-and-markdown-pipeline.md)

# 02 — Workspace, File Tree, & Graf Pemahaman (`d3-force`)

Dokumen ini membahas arsitektur **Workspace lokal bebas-struktur**, operasi berkas & folder yang aman terhadap symlink (`fileService.js`), tata letak shell utama (`WorkspaceGraphView.svelte`), pemisahan indeks catatan dari data graf, serta mesin visualisasi **Graf Pemahaman (*Knowledge Graph*)** berbasis `d3-force`.

---

## Ringkasan untuk Pengguna

- **Kebebasan Struktur Folder:** Anda bebas menyusun catatan Markdown (`.md`) dan aset sumber belajar (PDF, slide PPT, gambar, data JSON, dll.) di folder mana pun di dalam workspace—Silicon tidak memaksa struktur folder tertentu.
- **Graf Pemahaman Hidup:** Berbeda dari graf catatan biasa, **Graf Pemahaman** di Silicon memetakan seluruh **node topik Roadmap** lintas Field beserta panah prasyaratnya. Semakin banyak catatan terkait, referensi wajib, dan latihan yang Anda selesaikan pada sebuah topik, semakin besar ukuran node dan semakin penuh cincin progresnya.
- **Klik untuk Langsung Belajar:** Mengarahkan kursor ke sebuah node akan menyorot prasyarat masuk (biru) dan topik lanjutan keluar (sian) beserta kartu pratinjau; mengkliknya langsung membuka Roadmap Field terkait dan memfokuskan detail topik tersebut.

---

## 1. Struktur Workspace & Pemisahan Scaffolding

Setiap Workspace adalah direktori lokal biasa. Seluruh metadata internal disimpan di dalam `.silicon/` yang secara otomatis disembunyikan dari File Tree, pencarian, dan indeks catatan:

```text
Nama_Workspace/
├── .silicon/                       # Tersembunyi dari File Tree, Graph, & pencarian
│   ├── settings.json               # { workspaceName, description, createdAt, appearance, aiDefaults, fields[] }
│   ├── session.json                # State UI sesi (tab, dock, filter & kamera graf, practice state)
│   ├── roadmaps.json               # Roadmap DAG per Field (schemaVersion: 4)
│   ├── practice/
│   │   ├── questions/              # Latihan Soal (<slug>.json)
│   │   └── coding/                 # Latihan Coding (<slug>/problem.json + solutions/)
│   └── ai/
│       ├── threads/                # index.json + <threadId>.json
│       └── skills/<slug>/SKILL.md  # Built-in (pseudocode, learn, create-soal) & custom skills
├── Note A.md                       # Catatan & aset bebas di root atau sub-folder mana saja
├── slide-kuliah.pdf
└── a folder/
    ├── Note C.md
    └── diagram.png
```

### Invarian Read-Only vs Scaffolding (`src/main/ipc/workspaceIpc.js`)
- **`scaffoldWorkspaceStructure()`** hanya dipanggil secara eksplisit saat `workspace:create` atau `workspace:open-*` (dilindungi per-workspace lock):
  - Memastikan subdirektori `.silicon/`, `.silicon/practice/{questions,coding}`, dan `.silicon/ai/skills/` tersedia.
  - Menyinkronkan 3 skill bawaan (`pseudocode`, `learn`, `create-soal`) melalui `syncWorkspaceBuiltInSkills()` tanpa menimpa kustomisasi pengguna.
  - Menjalankan `migrateLegacyPracticeDirectory()` satu kali untuk memigrasikan berkas latihan `.md` legacy ke JSON v1.
- **`workspace:load-data`** bersifat murni **read-only**: memuat pengaturan workspace, pohon file (mengabaikan `.silicon/` dan symlink berbahaya), indeks catatan workspace (`nodes` untuk wikilink/backlink/`@mention`), dan seluruh roadmap tanpa pernah menulis disk.

---

## 2. File Tree & Operasi Entry (`src/main/fileService.js`)

Seluruh operasi manipulasi berkas/folder di File Tree melewati `pathGuard.js` dan memeriksa **`fs.lstat()`** sebelum dereference:

| Operasi (`fileService.js`) | Perilaku & Invarian Keamanan |
| :--- | :--- |
| `createWorkspaceFolder` | Memvalidasi nama folder (`assertSafeEntryName`), menolak target di `.silicon/` atau tabrakan nama. |
| `renameWorkspaceEntry` | Memeriksa `resolveNonSymlinkEntry` (menolak rename symlink) dan menjaga kontainment workspace. |
| `moveWorkspaceEntry` | Menolak pemindahan symlink serta menolak pemindahan folder ke dalam subdirektorinya sendiri. |
| `duplicateWorkspaceFile` | Menyalin berkas reguler non-symlink dengan suffix salinan unik. |
| `deleteWorkspaceEntry` | Memakai `allowSymlink: true` sehingga penghapusan symlink hanya melepas tautan (`unlink`) tanpa menghapus target asli. |

Di sisi UI (`FileTreeItem.svelte`, `FileTreeNewNoteRow.svelte`), setiap aksi penghapusan menghormati preferensi `general.confirmBeforeDelete`.

---

## 3. Workspace Shell, Unified Tab Bar, & Responsive Dock

`WorkspaceGraphView.svelte` bertindak sebagai shell utama dengan tata letak modular ala Zed & Obsidian:

```mermaid
flowchart LR
  subgraph Left["Sisi Kiri"]
    Rail["Activity Rail\n(File Tree | Graf | Perpustakaan | Practice | AI*)"]
    LeftDock["Left Dock (Resizable)\nFile Tree (170-400px) / AI Dock*"]
  end

  subgraph Center["Area Kerja Tengah (min 120px)"]
    Tabs["Unified Tab Bar\n(note | roadmap | skill | practice | practice-item | acp-registry)"]
    Pane["Active Main Pane (Lazy-Loaded Views)\nGraph | Field Menu | Roadmap | Editor | Practice | ACP Registry"]
  end

  subgraph Right["Sisi Kanan"]
    RightDock["Right Dock (Resizable 280-820px)\nAI Chat & Threads Panel"]
  end

  Rail --> LeftDock
  LeftDock --> Center
  Center --> RightDock
  Tabs --> Pane
```

- **Activity Rail Dinamis:** Ikon `File Tree`, `Graf Pemahaman`, `Perpustakaan`, dan `Practice` tetap di kiri, sementara tombol `AI Chat` dan `Threads` dapat ditempatkan di kiri atau kanan mengikuti `appSettings.ai.chatButtonPosition` / `threadButtonPosition`.
- **Responsive Sidebar Budgeting (`sidebarBudgetInfo`):** Mengalokasikan lebar dock kiri & kanan sambil selalu mempertahankan minimal `MIN_CENTER_WORKSPACE_WIDTH = 120px` untuk area kerja tengah. Drag resizer sash dibersihkan di `window.mouseup` maupun `window.blur`.
- **Lazy View Loading (`LAZY_VIEW_LOADERS`):** Komponen berat (`NoteWysiwygEditor`, `FieldRoadmapView`, `PracticeHubView`, `CodingPracticeWorkspace`, `QuestionPracticeSolver`, `AcpRegistryView`) dimuat on-demand dengan pelaporan error transparan jika gagal dimuat.

---

## 4. Mesin Graf Pemahaman (`d3-force`)

### Aliran Data Reaktif: Dari Roadmap ke Kanvas 60fps

Silicon memisahkan **Indeks Catatan** (digunakan untuk Wikilinks, Backlinks, dan `@mention` AI) dari **Graf Pemahaman** (diturunkan secara reaktif dari `.silicon/roadmaps.json` dan `fields`):

```mermaid
flowchart TD
  Roadmaps[".silicon/roadmaps.json + fields[]"] --> Builder["understandingGraph.js\nbuildUnderstandingGraphData()"]
  Builder --> Nodes["Nodes dengan ID Komposit\n(fieldName::roadmapNodeId)"]
  Builder --> Edges["Edges Prasyarat Berarah\n(fieldName::source->target)"]
  Nodes --> Filter["graphFilter.js\nFilter Boolean Rekursif (max depth 4)"]
  Filter --> Group["graphLayout.js\nPengelompokan + Elips Klaster PCA + Phyllotaxis Spiral"]
  Group --> Sim["d3-force Simulation ($state.raw)\nforceLink + forceManyBody + per-node forceCollide + forceX/Y"]
  Sim -->|"rAF Throttled (60fps)"| Canvas["SVG Canvas + Progress Rings + Cluster Aura"]
  Canvas -->|"Hover Node"| Card["UnderstandingGraphNodeCard.svelte\n(Sorot Prasyarat Masuk/Keluar)"]
  Canvas -->|"Klik Node"| Focus["openFieldRoadmapPage(field, { focusNodeId })\nBuka Roadmap & Fokus Detail Drawer"]
```

### Kalkulasi Progres & Pertumbuhan Ukuran Node

Agar konsisten dengan layar Roadmap (`FieldRoadmapView.svelte`), `computeUnderstandingNodeProgress()` memakai rumus yang sama persis:

```mermaid
flowchart LR
  Refs["Referensi Wajib Selesai\n(exclude optional & paid)"] --> Sum["Total Item Selesai /\nTotal Item Terukur"]
  Q["Latihan Soal Selesai"] --> Sum
  C["Latihan Coding Selesai"] --> Sum
  Notes["Catatan Terkait"] -->|"Jika progres 0 tapi ada catatan"| InProg["Status: in_progress"]
  Sum --> Growth["computeUnderstandingGrowthFactor()\n& computeUnderstandingNodeRadius()"]
  Growth --> Visual["Radius Node + Cincin Progres SVG\n+ Per-Node Collide Radius"]
```

- **Distribusi Awal Phyllotaxis Spiral (`computeSpiralOffset`):** Mengatur posisi awal node secara spiral sehingga Field dengan ≥ 50 topik tidak menumpuk saat simulasi dimulai.
- **Performa 60fps:** `rawNodes`, `simNodes`, dan `simLinks` disimpan dengan **`$state.raw`** agar terbebas dari overhead deep-proxy Svelte 5, dan tick simulasi di-throttle via `requestAnimationFrame` (`simTickVersion`).
- **Aura Klaster Ringan:** Menggunakan gradien radial SVG per-klaster (`showClusterAura`) tanpa filter `feGaussianBlur` yang membebani GPU.

---

## 5. Filter Rekursif, Pengelompokan Klaster, & Setelan Graf

Logika graf dipisahkan menjadi 4 modul murni di `src/renderer/src/lib/graph/` beserta 4 komponen UI dan disinkronkan dengan `src/main/utils/sessionSanitizer.js`:

| Modul & Komponen | Kapabilitas Teknis |
| :--- | :--- |
| **`understandingGraph.js`** + `UnderstandingGraphNodeCard.svelte` | Konversi `(roadmaps, fields)` menjadi node & edge prasyarat berarah, kalkulasi progres & pertumbuhan radius, mode warna semantik (`group` / `progress` / `level`), HUD ringkas progres total (`X/Y topik · Z%`), dan kartu pratinjau non-blocking saat hover. |
| **`graphFilter.js`** + `GraphFilterPopover.svelte` | Mesin filter boolean rekursif (`all` / `any` / `none`, maks. kedalaman 4, maks. 40 aturan) untuk atribut Roadmap: `topic` (termasuk topologi berarah `links_to` & `linked_from`), `field`, `group`, `status`, `level`, `progress`, `notesCount`, `solvedPracticeCount`, `totalPracticeCount`, `completedReferencesCount`, `hasNotes`, dan `completed`. |
| **`graphLayout.js`** + `GraphGroupPopover.svelte` | Pengelompokan berdasarkan `field`, `group`, `status`, atau `level` (`asc`/`desc`) dengan urutan semantik (`Selesai → Sedang Dipelajari → Belum Dimulai`; `Dasar → Menengah → Lanjut`), perhitungan elips klaster PCA (`computeEllipseForNodes`), dan spiral phyllotaxis. |
| **`graphSettings.js`** + `GraphSettingsPanel.svelte` | Kontrol **Tampilan** (`colorMode`, `scaleByProgress`, `progressScaleStrength` `0.5..2.0`, `showProgressRing`, `showClusterAura`, `arrows`, `textFadeThreshold` `[-3..3]`, `nodeSize` `0.4..2.5`, `linkThickness` `0.3..3.0`, re-animate) dan **Gaya Fisika** (`centerForce`, `repelForce`, `linkForce`, `linkDistance` `40..500`). |

> [!TIP]
> Aturan filter atau pengelompokan dari sesi versi lama (`file`, `folder`, `path`, `tags`, `aliases`, `prop:*`) secara otomatis dimigrasi/dibersihkan secara aman ke atribut Roadmap oleh `sessionSanitizer.js` sehingga sesi workspace lama tidak pernah error.

---

> [← 01 — Arsitektur Electron](./01-architecture-and-shell.md) · [Indeks Dokumentasi](./README.md) · [Berikutnya: 03 — Catatan Markdown & Pipeline →](./03-notes-and-markdown-pipeline.md)

> [← 03 — Catatan Markdown & Pipeline](./03-notes-and-markdown-pipeline.md) · **04 — Field & Roadmap DAG** · [Berikutnya: 05 — Practice Hub →](./05-practice-hub.md)

# 04 — Field, Perpustakaan, & Interactive Curriculum Roadmap (DAG)

Dokumen ini membahas siklus hidup **Field** (bidang ilmu setara mata kuliah perguruan tinggi), alur **Probing Awal**, validasi kurikulum ≥ 50 node, skema penyimpanan `.silicon/roadmaps.json` (`schemaVersion: 4`), algoritma layout DAG Sugiyama dua tingkat, kalkulasi progres, serta interaksi kanvas **Svelte Flow (`@xyflow/svelte`)**.

---

## Ringkasan untuk Pengguna

- **Kurikulum Standar Perguruan Tinggi:** Setiap Field yang disusun bersama AI dirancang menyerupai silabus perguruan tinggi terpercaya (seperti MIT OCW) dengan minimal **50 topik terstruktur** yang saling terhubung sebagai prasyarat berarah (DAG).
- **Probing Sebelum Roadmap:** Sebelum menyusun peta belajar, AI mengajukan beberapa soal diagnostik singkat (6–10 soal) agar kurikulum menyesuaikan dengan latar belakang dan *knowledge gaps* Anda.
- **Mode Baca & Mode Edit:** Di **Mode Baca**, klik topik mana saja untuk membuka *Detail Drawer* (deskripsi, prasyarat, referensi bacaan/video, catatan terkait, dan latihan). Beralih ke **Mode Edit** kapan saja untuk mengatur ulang node, memperbesar grup, menambah topik kustom, atau menjalankan *Auto-Layout*.

---

## 1. Alur Domain: Sumber Belajar → Probing → Roadmap → Perpustakaan

Diagram sekuens berikut menggambarkan bagaimana AI dan pelajar berkolaborasi membangun sebuah Field baru melalui skill `/learn` tanpa melanggar **Batasan AI**:

```mermaid
sequenceDiagram
  participant User as Pelajar
  participant UI as AI Chat & Roadmap UI
  participant AI as AI Orchestrator (ACP + MCP)
  participant Store as fieldService & roadmapService

  User->>UI: Mulai belajar Field baru + sumber belajar (buku/slide/web)
  UI->>AI: Jalankan giliran dengan skill /learn
  AI->>AI: Cek kecukupan sumber (read_workspace_files / web_search)
  loop Probing Pemahaman Awal (6-10 Soal)
    AI-->>UI: ask_user_question (kind: "probing")
    User->>UI: Pilih jawaban / "Saya belum tahu"
    UI->>AI: Kirim jawaban + evaluasi pemahaman
  end
  loop Penyusunan Inkremental (Batch >= 50 Node)
    AI->>AI: propose_topic_plan (append: true per kelompok)
    AI->>AI: Validasi >= 50 node, >= 3 grup, 70% coverage, DAG bercabang
  end
  AI-->>UI: Tampilkan Banner Konfirmasi Rencana Field
  User->>UI: Konfirmasi pembuatan Field
  UI->>Store: create_topic_field -> simpan settings.json & roadmaps.json
  Store-->>UI: Field tampil di Perpustakaan & Graf Pemahaman (tanpa auto-buat catatan)
```

### Penghapusan Field yang Non-Destruktif (`src/main/fieldService.js`)
`deleteFieldResources(workspacePath, fieldName)` menghapus metadata Field secara atomik **tanpa pernah menyentuh catatan pelajar**:
- Menghapus Field dari `.silicon/settings.json` dan menginvalidasi cache pengaturan.
- Menghapus entri roadmap terkait di `.silicon/roadmaps.json`.
- Melepas tautan `topicToThread` & `topicName` pada `.silicon/ai/threads/index.json` dan `<threadId>.json`.
- **Seluruh file `.md` dan aset lokal Anda tetap utuh di disk.**

---

## 2. Validasi Rencana Roadmap (`src/main/ai/roadmapPlanUtils.js`)

Untuk menjamin kualitas kurikulum dan menegakkan kebijakan **Zero-Fallback** (melarang template statis mini 4–9 node saat AI gagal), setiap proposal roadmap melewati validasi ketat:

| Konstanta / Aturan | Nilai & Fungsi |
| :--- | :--- |
| `MIN_ROADMAP_NODES` | `50` — Jumlah node topik minimum untuk Field hasil generate AI. |
| `MIN_ROADMAP_GROUPS` | `3` — Jumlah grup/fase kurikulum minimum. |
| `MIN_ROADMAP_GROUP_COVERAGE` | `0.7` (`70%`) — Proporsi minimum node yang harus tergabung dalam grup. |
| Struktur DAG Bercabang | Memeriksa `fanOutCount >= 2` agar kurikulum membentuk DAG nyata, bukan rantai linear tunggal. |
| Batching Inkremental | `mergeRoadmapPlans()` mendukung pemanggilan `propose_topic_plan` berulang dengan `append: true` agar 50+ node tidak terpotong batas output token. |
| Strict JSON Parsing | `safeParseToolArguments()` mengembalikan `{ ok: false, args: { __jsonParseError: true, __errorMessage } }` saat argumen rusak—bukan `{}` diam-diam. |

---

## 3. Skema Data Roadmap (`schemaVersion: 4`)

Seluruh roadmap per Field disimpan dalam satu berkas `.silicon/roadmaps.json` (keyed by `fieldName`), ditulis secara atomik melalui `withFileLock` + `writeJsonAtomic` oleh modul di `src/main/roadmap/` (`roadmapSchema.js`, `roadmapStorage.js`, `roadmapGraphOps.js`, `roadmapTemplates.js`):

```mermaid
erDiagram
  FIELD_ROADMAP ||--o{ WEB_SOURCE : "has"
  FIELD_ROADMAP ||--o{ ROADMAP_GROUP : "organizes"
  FIELD_ROADMAP ||--|{ ROADMAP_NODE : "contains"
  FIELD_ROADMAP ||--o{ ROADMAP_EDGE : "connects"
  ROADMAP_GROUP ||--o{ ROADMAP_NODE : "groups"
  ROADMAP_NODE ||--o{ REFERENCE_ITEM : "cites"
  ROADMAP_NODE ||--o{ NOTE_LINK : "links"
  ROADMAP_NODE ||--o{ PRACTICE_LINK : "tracks"

  FIELD_ROADMAP {
    int schemaVersion "4"
    string fieldName PK
    boolean isManual
    string description
    string graphColor
  }
  ROADMAP_GROUP {
    string id PK
    string title
    string level "dasar | menengah | lanjut"
    number width
    number height
  }
  ROADMAP_NODE {
    string id PK
    string groupId FK
    string title
    string level
    string description "Markdown + KaTeX"
    boolean completed
  }
  ROADMAP_EDGE {
    string id PK
    string source FK
    string target FK
  }
  REFERENCE_ITEM {
    string id PK
    string title
    string url
    boolean optional
    boolean paid
    boolean completed
  }
```

### Algoritma Layout & Kalkulasi Progres (`src/main/roadmapService.js` & `src/main/roadmap/`)
- **Pure Read-Only Loader:** `loadAllWorkspaceRoadmaps()` bersifat read-only penuh dan mengembalikan `structuredClone()` agar state cache tidak pernah termutasi dari luar.
- **Sanitasi DAG & Reduksi Transitif (`sanitizeAndReduceDagEdges`):** Memutus siklus dengan DFS (*cycle breaking*) dan menghapus edge transitif yang redundan agar kanvas tetap bersih.
- **Two-Level Sugiyama DAG Layout (`layoutRoadmapGraph`):** Menjalankan layout mikro di dalam setiap grup terlebih dahulu untuk menghitung dimensi optimal grup, kemudian menjalankan layout makro antar grup.
- **Kalkulasi Progres (`computeNodeProgress` & `computeRoadmapProgress`):**
  - Referensi bertanda `optional: true` atau `paid: true` **dikecualikan** dari penyebut progres (`isReferenceCountedForProgress`).
  - Progres node menggabungkan referensi wajib selesai + latihan soal selesai + latihan coding selesai. Bila sebuah node memiliki `0` item terukur, fallback ke flag boolean `node.completed`.

---

## 4. Antarmuka Svelte Flow (`@xyflow/svelte`) & State Mode

Kanvas Roadmap mendukung dua mode operasi yang jelas dengan persistensi ter-debounce:

```mermaid
stateDiagram-v2
  [*] --> ReadMode
  ReadMode --> ReadMode : "Hover Node -> Sorot edge (initial / terminal / both)"
  ReadMode --> DrawerOpen : "Klik Node / focusNodeRequest dari Graf Pemahaman"
  DrawerOpen --> ReadMode : "Tutup Detail Drawer"
  ReadMode --> EditMode : "Aktifkan Mode Edit"
  EditMode --> EditMode : "Drag / Resize Grup / Connect Edge / Inspector CRUD"
  EditMode --> Persisting : "Debounce save (workspace:save-roadmap)"
  Persisting --> EditMode : "Simpan selesai & segarkan Graf Pemahaman"
  EditMode --> ReadMode : "Keluar Mode Edit -> flushPendingPersist()"
```

| Komponen / Modul | Tanggung Jawab |
| :--- | :--- |
| **`FieldRoadmapView.svelte`** | Kanvas `SvelteFlow` (`Background`, `Controls`), menyimpan `flowNodes` dan `flowEdges` dalam **`$state.raw`** yang disinkronkan via `$effect.pre()`. Mengelola `isEditorMode`, `focusNodeRequest` (dari Graf Pemahaman), dan *Detail Drawer*. |
| **`RoadmapFlowNode.svelte`** | Kartu topik selebar `240px` (`type: 'roadmapTopic'`) dengan handle target atas & source bawah, indikator selesai, serta progress bar agregat. |
| **`RoadmapGroupNode.svelte`** | Container grup (`type: 'roadmapGroup'`) dengan badge level, penghitung `completed/total`, dan `NodeResizer` saat dipilih pada Mode Edit. |
| **`RoadmapEditorInspector.svelte`** | Panel inspektor Mode Edit dengan 4 tab (`field`, `node`, `group`, `edge`) untuk mengatur deskripsi & warna graf Field, CRUD node/grup/edge, auto-layout, serta menautkan referensi, catatan, dan latihan. |
| **`roadmapGroupResize.js`** | Fungsi geometri murni (`computeGroupMemberBounds`, `canResizeGroupTo`, `applyGroupResizeToRoadmap`) yang menjaga ukuran minimum grup (`288×152`), padding anak (`x >= 12`, `y >= 50`), mencegah grup menyusut menimpa anak, dan menggeser koordinat relatif anak saat tepi atas/kiri di-resize. |

---

> [← 03 — Catatan Markdown & Pipeline](./03-notes-and-markdown-pipeline.md) · [Indeks Dokumentasi](./README.md) · [Berikutnya: 05 — Practice Hub →](./05-practice-hub.md)

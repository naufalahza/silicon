> [← 02 — Workspace & Graf Pemahaman](./02-workspace-and-knowledge-graph.md) · **03 — Catatan Markdown & Pipeline** · [Berikutnya: 04 — Field & Roadmap DAG →](./04-fields-and-roadmap.md)

# 03 — Catatan Markdown, Editor Multi-Mode, & Pipeline Rendering

Dokumen ini menjelaskan subsistem pencatatan *Discovery-Based Learning* di Silicon: layanan baca/tulis catatan yang aman terhadap LaTeX (`noteService.js`), editor 4-mode (`NoteWysiwygEditor.svelte`), properti frontmatter bergaya Obsidian, resolusi tautan internal 6-tingkat, embeds aset lokal, serta pipeline rendering Markdown + KaTeX + Mermaid (`pele`) + Syntax Highlighting.

---

## Ringkasan untuk Pengguna

- **Tulis dengan Nyaman di 4 Mode:** Beralih mulus antara mode **Visual (WYSIWYG)** untuk menulis rapi seperti dokumen, **Source** untuk sintaks Markdown berwarna, **Raw** untuk teks mentah, dan **Read** untuk membaca bebas distraksi.
- **Alat Bantu Penulisan Instan:** Ketik `/` untuk membuka *Slash Command Palette* (14 blok cepat termasuk KaTeX, Mermaid, tabel, dan callout) atau ketik `[[` untuk menautkan catatan lain berdasarkan judul, path, maupun alias.
- **Rumus Matematika & Diagram Native:** Mendukung rumus **KaTeX** inline (`$...$`) & blok (`$$...$$`), diagram **Mermaid** dengan tombol *Diagram / Code* dan *lightbox zoom/pan*, serta pewarnaan sintaks termasuk **Pseudocode (Rinaldi Munir)**.

---

## 1. Layanan Catatan Backend (`src/main/noteService.js`)

Seluruh operasi baca, simpan, rename, dan hapus catatan mematuhi batas keamanan ketat:

- **Validasi Ekstensi Ketat:** Hanya mengizinkan berkas `.md` dan `.markdown` (`ALLOWED_NOTE_EXTENSIONS`), menolak direktori dan symlink.
- **Konkurensi & Atomic Write:** `saveNoteFile` berjalan di dalam `withFileLock()` + `writeFileAtomic()`, mendukung rename otomatis saat `title` diubah (`renameFile`), serta pembukaan/penciptaan idempoten (`openIfExists` via `workspace:open-or-create-note`).
- **YAML Aman LaTeX (`src/main/utils/yamlLite.js`):**
  - Menerapkan *single-pass unescape* khusus untuk string *double-quoted* (`"..."`), sedangkan string *single-quoted* (`'...'`) tidak memproses backslash escape (hanya `'' -> '`). Ini menjamin perintah LaTeX seperti `\theta`, `\nabla`, dan `\rho` tidak pernah rusak menjadi karakter kontrol.
  - Memblokir kunci `__proto__`, `constructor`, dan `prototype` (anti *prototype pollution*).

---

## 2. Editor Multi-Mode, Properti, & Race Protection

### `NoteWysiwygEditor.svelte`
Komponen editor tunggal ini dipakai ulang untuk dua tipe dokumen (`docType: 'note' | 'skill'`):
- **4 Mode Tampilan:** `visual` (WYSIWYG), `source` (`lib/markdown/sourceHighlight.js`), `raw`, dan `read`.
- **Perangkat Penulisan:**
  - `/` **Slash Command Palette** (14 perintah: H1–H3, bullet/ordered list, checklist, blockquote, code block, Mermaid diagram, block/inline KaTeX, `[[wikilink]]`, tabel, horizontal rule).
  - `[[` **Wikilink Autocomplete** (mencari judul catatan, Field, dan alias), *selection bubble menu*, popover KaTeX interaktif, dan link popover.
  - **Dual 150-step Undo/Redo Stacks** terpisah untuk mode Visual dan Source dengan pemulihan posisi caret.
- **Properti Frontmatter (`NotePropertiesPanel.svelte` & `noteProperties.js`):**
  - Merender blok YAML frontmatter sebagai panel properti kolapsibel (mendukung `tags`, `aliases`, dan properti kustom bertipe `text`, `list`, `number`, `checkbox`, `date`).
  - `collectWorkspacePropertyCatalog()` menyediakan autocomplete nama & tipe properti lintas workspace, sementara `extraLines` mempertahankan blok YAML kompleks yang tidak diedit agar *round-trip* tetap lossless.

### Alur Simpan & Perlindungan Race Condition
Karena pengguna dapat berpindah tab dengan cepat saat penyimpanan sedang berjalan (`onChange`, `onBlur`, atau `manual` `Ctrl+S`), editor menggunakan token sekuens monotonik (`loadSeq`, `saveSeq`) dan snapshot lokal sebelum setiap `await`:

```mermaid
sequenceDiagram
  participant User as Pengguna
  participant Editor as NoteWysiwygEditor.svelte
  participant IPC as Main (noteService.js)
  participant Disk as File .md

  User->>Editor: Edit teks (trigger onChange / Ctrl+S)
  Editor->>Editor: Snapshot (targetPath, savedSnapshot, mySaveSeq = ++saveSeq)
  Editor->>IPC: workspace:save-note(targetPath, content)
  Note over User,Editor: Pengguna berpindah ke Tab Catatan B sebelum IPC selesai
  IPC->>Disk: withFileLock + writeFileAtomic(targetPath)
  Disk-->>IPC: OK
  IPC-->>Editor: Result
  Editor->>Editor: Cek (mySaveSeq === saveSeq && currentPath === targetPath)
  alt Masih catatan & versi yang sama
    Editor->>Editor: Tandai clean & perbarui lastSavedSnapshot
  else Tab sudah berubah / ada edit lebih baru
    Editor->>Editor: Abaikan pembaruan state UI (cegah timpa Catatan B)
  end
```

---

## 3. Pipeline Rendering Markdown Terpusat

Seluruh permukaan Markdown di Silicon (Editor Catatan, Read Mode, AI Chat, Roadmap Drawer, dan Practice Solver) menggunakan satu pipeline terpusat di `src/renderer/src/lib/markdown/` agar konsisten dan bebas XSS:

```mermaid
flowchart LR
  Raw["Raw Markdown + LaTeX"] --> MathExt["extractMarkdownMath()\n(Nonce per render, lewati code blocks)"]
  MathExt --> MD["markdown-it (html: false, linkify: true)\n+ safeLink + workspaceLink + embed + footnote"]
  MD --> MathApply["applyMathPlaceholders()\n(KaTeX trust: false, LRU 600, non-code text nodes)"]
  MathApply --> DOM["Rendered HTML Container"]
  DOM --> Actions["Svelte Actions:\nmermaidAction (pele/lazy) | embedAction (readAsset)\nworkspaceLinkAction | footnoteAction | copy-code"]
```

### Rincian Modul Pipeline
1. **`markdownRenderer.js` & `safeLink.js`:**
   - `createSafeMarkdownIt()` menyetel `html: false` dan meng-override `md.validateLink = isSafeMarkdownLink` (hanya mengizinkan `#`, `http:`, `https:`; menolak `javascript:`, `data:`, `file:`, `vbscript:`, dan protocol-relative `//`).
   - Tautan eksternal otomatis diberi `target="_blank" rel="noopener noreferrer"`.
2. **`mathUtils.js`:**
   - Mendukung inline (`$...$`, `\(...\)`) dan display (`$$...$$`, `\[...\]`) dengan KaTeX `trust: false` dan **LRU cache 600 entri**.
   - Memakai token placeholder berbasis **nonce acak per render** dan hanya mengganti text node di luar tag/atribut HTML serta blok kode (mencegah *attribute breakout*).
   - Mendukung preferensi `compactInlineMathHover` (`compactSimpleInlineFractions`).
3. **`mermaidRenderer.js` (`pele/lazy`):**
   - Lazy-load `pele/lazy` dengan eviksi cache promise saat `.catch()` agar error transien dapat dicoba ulang.
   - Cache SVG hingga **150 entri**, membatasi `linkSchemes: ['http', 'https']`, `imageSchemes: ['https']`, serta sanitasi tambahan via `DOMParser` (menghapus `<script>`, `<iframe>`, `<foreignObject>`, dan atribut `on*`).
   - `use:mermaidAction` menyediakan toggle *Diagram / Code*, salin sumber, dan modal lightbox zoom/pan (dengan cleanup `keydown` pada `destroy()`).
4. **`codeHighlight.js`:**
   - Menggunakan `highlight.js/lib/core` dengan 17 bahasa terdaftar selektif ditambah 2 grammar kustom: **`pseudocode`** (notasi algoritmik Rinaldi Munir) dan **`mermaid`**.
5. **`noteSerializer.js`:**
   - Menyediakan template catatan (`blank`, `summary`, `concept`), cache HTML (`400` entri LRU), serta konversi balik DOM → Markdown untuk mode WYSIWYG.

---

## 4. Resolusi Tautan Internal 6-Tingkat, Embeds, & Footnotes

### Algoritma Resolusi Wikilink (`src/main/utils/noteLinkResolver.js`)
Mengekstrak `[[Target|Alias]]`, `[[Target#Heading]]`, `[[Target#^block-id]]`, `![[Embed]]`, `[label](<path>)`, dan *reference links* sambil mengabaikan fenced & inline code blocks. Target dicocokkan berurutan dari tingkat 1 hingga 6:

```mermaid
flowchart TD
  Link["Target Tautan (mis. [[Big-O#Definisi]])"] --> T1["1. Path relatif terhadap folder catatan sumber"]
  T1 -->|"Tidak cocok"| T2["2. Path dari root workspace"]
  T2 -->|"Tidak cocok"| T3["3. Kecocokan suffix path"]
  T3 -->|"Tidak cocok"| T4["4. Basename (dengan / tanpa .md)"]
  T4 -->|"Tidak cocok"| T5["5. Properti frontmatter title"]
  T5 -->|"Tidak cocok"| T6["6. Properti frontmatter aliases / alias"]
  T1 & T2 & T3 & T4 & T5 & T6 -->|"Cocok (>= 1 kandidat)"| Rank["pickBestCandidate()\n+1000 folder sama | +50/segmen prefix | +100 Field sama | path terpendek"]
  T6 -->|"Tidak ada kandidat"| Unresolved["Tautan belum dibuat (klik -> buat catatan baru)"]
```

### Embeds & Asset Service (`src/main/utils/assetService.js`, `embedRenderer.js`)
- Mendukung `![alt](target)` dan `![[target]]` untuk gambar eksternal `https:` maupun berkas lokal workspace via `window.api.workspace.readAsset` (cache LRU 120 entri di renderer).
- Batas keamanan dan ukuran:
  - Media inline base64 (gambar, audio, video): maks. **`25 MB`** (`MAX_INLINE_MEDIA_BYTES`).
  - Embed kutipan catatan Markdown: maks. **`512 KB`** (`MAX_MARKDOWN_EMBED_BYTES`).
  - PDF & berkas lain dirender sebagai kartu metadata interaktif (klik untuk membuka lewat aplikasi default yang sudah melewati denylist executable).
  - Menolak URL eksternal non-izinkan, symlink, dan segmen `.silicon/`.

### Footnotes & Navigasi Fragmen (`footnotePlugin.js`)
- Mendukung catatan kaki multi-baris `[^label]` dengan tautan kembali (`↩`) lossless (`data-footnote-label`).
- `scrollToNoteFragment()` menggulir dan menyorot `#Heading`, sub-heading `#H1#H2`, dan block anchor `#^block-id` secara halus.

---

> [← 02 — Workspace & Graf Pemahaman](./02-workspace-and-knowledge-graph.md) · [Indeks Dokumentasi](./README.md) · [Berikutnya: 04 — Field & Roadmap DAG →](./04-fields-and-roadmap.md)

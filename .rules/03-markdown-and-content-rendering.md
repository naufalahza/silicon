# Rule 03: Markdown Parsing, Practice JSON Schema, & Safe Content Rendering

> Mengacu pada [`notebook-app/syntax.md`](../notebook-app/syntax.md), [`notebook-app/app-spec.md`](../notebook-app/app-spec.md), dan implementasi aktual di `src/renderer/src/lib/markdown/`, `src/main/utils/practiceJson.js`, `src/main/utils/practiceStorage.js`, serta `src/main/practiceParser.js`.

## 1. Satu Pipeline Markdown + KaTeX + Mermaid + Extensions Terpusat

- **Single Source of Truth:** Konsolidasikan seluruh rendering Markdown + KaTeX + Mermaid + Syntax Highlighting + Ekstensi Workspace melalui modul bersama di `src/renderer/src/lib/markdown/` (`markdownRenderer.js`, `safeLink.js`, `mathUtils.js`, `mermaidRenderer.js`, `workspaceLinkPlugin.js`, `embedPlugin.js`, `embedRenderer.js`, `footnotePlugin.js`, `noteProperties.js`, `noteSerializer.js`) dengan LRU cache terbatas, click delegation `copy-code` terpadu, dan kebijakan sanitasi seragam.
- **Konfigurasi Keamanan Wajib pada Pipeline Rendering:**
  1. `new MarkdownIt({ html: false, linkify: true, ... })` — raw HTML selalu dinonaktifkan.
  2. **Override `md.validateLink` (`src/renderer/src/lib/markdown/safeLink.js`):** Hanya izinkan tautan berprotokol `http:`, `https:`, atau anchor `#` pada tautan eksternal (`isSafeMarkdownLink`); validasi target workspace relatif via `isSafeWorkspaceRelativeTarget` dan target embed via `isSafeMarkdownEmbedTarget`. Tolak path drive (`C:`), protocol-relative (`//attacker/...`), `file:`, `javascript:`, `data:`, `vbscript:`, dan `ftp:`. Pastikan link popover editor (`NoteWysiwygEditor.svelte`) konsisten dengan allowlist ini.
  3. **KaTeX (`mathUtils.js`):** Selalu set `trust: false` dan gunakan LRU cache terbatas (600 entri).
  4. **Mermaid (`mermaidRenderer.js` via `pele/lazy`):**
     - Evict `peleModulePromise = null` pada `.catch` agar kegagalan impor transien tidak merusak render Mermaid selamanya.
     - Batasi `linkSchemes: ['http', 'https']`, `imageSchemes: ['https']`, dan jalankan sanitasi DOMParser (`script`/`iframe`/`foreignObject`/`on*`).
     - Simpan referensi cleanup modal zoom (`activeZoomCleanup`) dan cabut `window.addEventListener('keydown', ...)` sebelum mengganti modal yang sudah ada maupun saat Svelte action `destroy()`.
  5. **Workspace Links, Embeds, & Footnotes:**
     - `workspaceLinkPlugin.js`: Mendukung `[label](path)` relatif dan `[[wikilink]]` (diselesaikan 6-tingkat oleh `src/main/utils/noteLinkResolver.js`, termasuk `#Heading` dan `#^block-id`), serta menekan false-positive `linkify` pada nama berkas seperti `foo.md`.
     - `embedPlugin.js` & `embedRenderer.js`: Merender `![alt](target)` untuk gambar, audio, video, PDF/file card, dan cuplikan catatan Markdown lokal via `window.api.workspace.readAsset` (`src/main/utils/assetService.js`, LRU cache 120 entri, batas ukuran ketat).
     - `footnotePlugin.js`: Mendukung catatan kaki multi-baris `[^label]` dengan backref lossless (`data-footnote-label`) dan navigasi fragmen Obsidian (`scrollToNoteFragment`).
  6. **Syntax Highlighting (`codeHighlight.js`):** Gunakan `highlight.js/lib/core` dengan daftar bahasa terdaftar secara eksplisit (termasuk grammar kustom `pseudocode` & `mermaid`) agar bundle tetap ramping; jaga konsistensi peta alias `LANGUAGE_ALIASES` dan `normalizeDisplayLanguage` (termasuk `jsx`, `tsx`, `md`, `htm`, `hpp`, `h`); selalu escape fallback plaintext.
  7. **Anti-XSS & Anti-Attribute Breakout pada `{@html}` & `innerHTML`:**
     - **DILARANG KERAS** menyisipkan teks mentah pengguna (`block.textContent`, hasil regex shortcut `# `, `- [ ] `, `> `, atau `initialText`) langsung ke `innerHTML` di `NoteWysiwygEditor.svelte`—selalu gunakan `escapeHtml()` atau buat node via `document.createElement` + `textContent`.
     - **Dilarang memakai placeholder sentinel statis (`@@CHAT_MATH_INL_0@@`, `@@WYSIWYG_INL_0@@`) pasca-render** yang diganti global pada string HTML—pola tersebut dapat menembus atribut HTML (`href="..."`, `alt="..."`, `data-mermaid="..."`) dan merusak blok kode. Gunakan aturan token inline/block `markdown-it` resmi atau nonce acak per-render (`mathUtils.js`) yang hanya mengganti konten teks di luar tag/atribut HTML dan blok kode.
     - Konversi task list (`- [ ]` / `- [x]`) wajib dilakukan sebagai plugin token `markdown-it` agar nested list tidak rusak oleh regex HTML non-greedy.

---

## 2. Frontmatter Catatan & Skema Latihan Soal/Coding

### 2.1. Properti Catatan (`**/*.md` di Workspace, di luar `.silicon/`)
```markdown
---
title: Judul Catatan
tags:
  - Field A
  - Field B
aliases:
  - Ringkasan A
---
```
- Ditampilkan sebagai panel properti terstruktur (`NotePropertiesPanel.svelte` + `noteProperties.js`) di atas kanvas WYSIWYG (mendukung `tags` dan properti kustom bertipe `text`, `list`, `number`, `checkbox`, `date`), serta mendukung penulisan bebas di root workspace maupun sub-folder bertingkat (`a folder/SubTopic/Node.md`).
- **Standarisasi & Keamanan Parser YAML:**
  - Hindari menduplikasi parser/escaper YAML tulisan tangan di banyak file; konsolidasikan pada utilitas teruji (`yamlLite.js`, `noteProperties.js`).
  - **Waspada Bug Backslash LaTeX:** Jangan pernah melakukan chained `.replace(/\\n/g, '\n')...replace(/\\\\/g, '\\')` pada string YAML—pola itu merusak perintah LaTeX (`\theta` -> `\<TAB>heta`, `\nabla` -> `\<NEWLINE>abla`, `\rho` -> `\<CR>ho`) serta string berakhiran `\\`. Wajib single-pass unescape khusus double-quoted string (`"..."`), sedangkan **single-quoted string (`'...'`) tidak memproses backslash escape** (hanya `''` -> `'`).
  - **Anti Prototype Pollution:** Saat membangun objek dari kunci YAML (`yamlLite.js`, `noteProperties.js`), gunakan `Object.create(null)` atau tolak eksplisit kunci `__proto__`, `constructor`, dan `prototype`.

### 2.2. Skema Kanonis Latihan Soal (`.silicon/practice/questions/<slug>.json`)
Sesuai `notebook-app/app-spec.md`, `practiceJson.js`, dan `practiceStorage.js`, **Latihan Soal** mendukung:
- **Gaya soal:** `to_the_point` (langsung) atau `long_form` (teks panjang / studi skenario).
- **Multi-lapis `sub_questions` rekursif** (`a -> i -> 1 -> (a) -> ...`) untuk soal beranak.
- **Proses pengerjaan per soal/sub-soal (`app-spec.md`):** Setiap pertanyaan soal maupun sub-soal dapat menyimpan ruang proses pengerjaan berupa teks atau gambar *(teks aktif; lampiran gambar mengikuti spesifikasi saat diaktifkan—simpan gambar secara aman di dalam direktori `.silicon/practice/` melalui `pathGuard`)*.
- **4 Tipe Jawaban:**
  1. `multiple_choice` — Beberapa opsi jawaban (**Default 5 opsi `A`–`E`**, atau **2 opsi jika Benar/Salah**) yang dirender dalam urutan terurut.
  2. `numeric` — Isian bilangan (mendukung integer, desimal `.`/`,`, negatif, notasi ilmiah, dan pecahan `a/b`) yang dapat diverifikasi secara deterministik oleh evaluator matematika berbasis AST (`mathEvaluator.js`, tanpa `node:vm`!).
  3. `short_text` — Jawaban teks singkat.
  4. `markdown_text` — Jawaban teks panjang berformat Markdown + LaTeX (dengan tab Tulis/Pratinjau).
- **Tingkat Kesulitan `1–10`:**
  - `1–5` (Normal — elementer hingga persiapan ujian tingkat Sarjana): dapat di-generate AI (`MAX_AI_PRACTICE_DIFFICULTY = 5`).
  - `6–10` (Lanjutan / Masokis hingga setara Olimpiade Internasional): **hanya** berasal dari impor soal buatan manusia atau fitur **OCR teks soal**.
- **Penyimpanan Kanonis JSON (`schemaVersion: 1`, `kind: "questions"`):**
  - Setiap soal disimpan sebagai satu berkas `.json` di `.silicon/practice/questions/<slug>.json` dengan objek `meta` dan pohon rekursif `question` (`answer` tunggal per leaf + `sub_questions`).
  - Seluruh field teks (`prompt`, `options`, `hint`, `value`, `explanation`) tetap menyimpan string Markdown + `$LaTeX$` utuh tanpa risiko kerusakan escape YAML.
  - **Migrasi Legacy:** Parser legacy (`~~~question` / `answers: [...]` di `practiceParser.js`) hanya dipertahankan untuk migrasi satu kali dari berkas `.md` lama ke `.json` dan impor legacy—hapus seluruh dead serializer Markdown/YAML yang tidak lagi dipanggil, dan jangan menuliskan instruksi format `~~~question` baru pada template agen/skill.

### 2.3. Skema Kanonis Latihan Coding (`.silicon/practice/coding/<slug>/problem.json`)
- Mendukung 2 mode:
  1. **`implementation` (LeetCode-Style):** Template kode untuk dilengkapi pelajar + test case (visible & hidden).
  2. **`debugging` (2-Tahap):** Pelajar wajib mengidentifikasi akar penyebab bug terlebih dahulu (`bugIdentification` gate) sebelum editor perbaikan kode dibuka. Setelah `unlocked === true` atau `status === 'solved'`, evaluasi ulang yang keliru **tidak boleh** mengunci balik editor (`unlocked: Boolean(bugId.unlocked) || isCorrect`).
- Mendukung `languageMode`: **`restricted`** (dikunci pada satu/beberapa bahasa) atau **`free`** (bebas memilih dari 8 bahasa yang didukung).
- Setiap tantangan coding disimpan dalam subdirektori terisolasi `.silicon/practice/coding/<slug>/` berisi `problem.json` (`schemaVersion: 1`, `kind: "coding"`, `meta`, `descriptionMarkdown`, `spec`) dan direktori kode solusi `.silicon/practice/coding/<slug>/solutions/<solutionFile>`. Berkas `.md` lama (`~~~coding-spec` + `_solutions/<slug>/`) dimigrasikan secara terkontrol saat pembukaan workspace (bukan di jalur baca `listPracticeItems`).

---

## 3. Editor Catatan WYSIWYG & Source Mode (`NoteWysiwygEditor.svelte`)

- Menyediakan mode **Visual (WYSIWYG)**, **Source (Markdown bersintaks warna)**, **Raw**, dan **Baca (Read)** serta digunakan ulang untuk mengedit catatan maupun file `SKILL.md` (`docType: 'note' | 'skill'`).
- **Kualitas, Integritas Save, & Performa Editor:**
  - `persistNote` wajib meng-capture `(targetPath, savedSnapshot, saveSeq)` **sebelum `await`** dan memverifikasi setelah `await` bahwa `note?.path === targetPath` sebelum me-reset `isDirty` atau mengirim `onSaved({ previousPath: targetPath, ... })`—mencegah tab baru tertimpa catatan lama saat user berpindah tab.
  - `loadNoteIntoEditor` wajib memiliki cancellation/sequence token (`loadSeq`) melintasi `await tick()`.
  - Konsolidasikan shortcut blok kode & Mermaid (`handleEditorKeydown` + `tryApplyBlockMarkdownShortcut`) agar ```` ```mermaid ```` + Enter selalu menghasilkan blok Mermaid.
  - Hindari serialisasi `editorDomToMarkdown()` ganda pada setiap ketukan tombol dan hindari rebuild `sourceEditorEl.innerHTML` sinkron penuh maupun pemindaian `O(N^2)` pada setiap keystroke.
  - Jangan menambahkan penggunaan `document.execCommand` baru—migrasi bertahap ke manipulasi `Selection`/`Range` modern yang aman.
  - Jaga agar pencarian popover wikilink tidak unmount saat user mulai mengetik (pisahkan flag visibilitas input pencarian dari nilai `wikiMenu.query`).
  - Sentralisasikan shortcut simpan (`Ctrl+S` / custom `save-note` hotkey) pada satu handler dengan save-coalescing lock agar tidak memicu 2 penulisan bersamaan.

## 4. Visualisasi Data, Persamaan, & Model 3D (Roadmap Konten)
- **KaTeX:** Aktif penuh untuk inline (`$...$`, `\(...\)`) dan display (`$$...$$`, `\[...\]`), dengan opsi pecahan inline ringkas (`compactInlineMathHover`).
- **`plotly.js` (Plot Data & Persamaan)** dan **3D Model Viewer (`*.obj` di workspace)**: Mengikuti spesifikasi `app-spec.md` & `syntax.md` saat fitur diaktifkan—gunakan tema transparan yang selaras dengan Atom One Dark/Light dan tema kustom.

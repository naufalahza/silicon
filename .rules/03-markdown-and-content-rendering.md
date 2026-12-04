# Rule 03: Markdown Parsing, Question/Coding Syntax, & Safe Content Rendering

> Mengacu pada [`notebook-app/syntax.md`](../notebook-app/syntax.md), [`notebook-app/app-spec.md`](../notebook-app/app-spec.md), dan implementasi aktual di `src/renderer/src/lib/markdown/` serta `src/main/practiceParser.js`.

## 1. Satu Pipeline Markdown + KaTeX + Syntax Highlighting Terpusat

- **Single Source of Truth:** Jangan menduplikasi inisialisasi `MarkdownIt` + `KaTeX` + `highlight.js` secara terpisah di `noteSerializer.js`, `AiFieldCreationChat.svelte`, dan `FieldRoadmapView.svelte`. Konsolidasikan ke satu modul renderer bersama yang memiliki LRU cache terbatas dan kebijakan sanitasi seragam.
- **Konfigurasi Keamanan Wajib pada Pipeline Rendering:**
  1. `new MarkdownIt({ html: false, linkify: true, ... })` — raw HTML selalu dinonaktifkan.
  2. **Override `md.validateLink`:** Hanya izinkan tautan berprotokol `http:`, `https:`, atau anchor `#`. Tolak path relatif (`/Windows/...`), protocol-relative (`//attacker/...`), `file:`, `javascript:`, `data:`, dan `ftp:`.
  3. **KaTeX:** Selalu set `trust: false` dan gunakan LRU cache terbatas (`mathUtils.js`).
  4. **Syntax Highlighting:** Gunakan `highlight.js/lib/core` dengan daftar bahasa terdaftar secara eksplisit (`codeHighlight.js`) agar bundle tetap ramping; selalu escape fallback plaintext.
  5. **Anti-XSS pada `{@html}` & `innerHTML`:**
     - **DILARANG KERAS** menyisipkan teks mentah pengguna (`block.textContent`, hasil regex shortcut `# `, `- [ ] `, `> `, atau `initialText`) langsung ke `innerHTML` di `NoteWysiwygEditor.svelte`—selalu gunakan `escapeHtml()` atau buat node via `document.createElement` + `textContent`.
     - Hindari substitusi placeholder sentinel statis (`@@...@@`) pasca-render yang dapat menembus atribut HTML (`href="..."`, `alt="..."`). Gunakan aturan token inline/block `markdown-it` atau nonce acak per render yang hanya mengganti teks di luar tag/atribut HTML, dan terapkan sanitasi HTML defensif (mis. DOMPurify dengan allowlist KaTeX/MathML) pada sink `{@html}`.
     - Konversi task list (`- [ ]` / `- [x]`) wajib dilakukan sebagai plugin token `markdown-it` agar nested list tidak rusak oleh regex HTML non-greedy.

---

## 2. Frontmatter Catatan & Komponen Soal/Coding

### 2.1. Properti Catatan (`**/*.md` di Workspace, di luar `.silicon/`)
```markdown
---
title: Judul Catatan
tags:
  - Field A
  - Field B
links:
  - Konsep Terkait
---
```
- Ditampilkan sebagai *metadata property pills* interaktif di atas kanvas WYSIWYG (bukan YAML mentah), dan mendukung penulisan bebas di root workspace maupun sub-folder bertingkat (`a folder/SubTopic/Node.md`).
- **Standarisasi Parser YAML:** Hindari menduplikasi parser/escaper YAML tulisan tangan di banyak file (`practiceParser.js`, `noteSerializer.js`, `noteService.js`, `settingsService.js`, `index.js`). Gunakan library YAML standar (`yaml` / `js-yaml`) atau satu modul utilitas YAML teruji yang **benar menangani backslash ganda LaTeX**.
  - **Waspada Bug Backslash LaTeX:** Jangan pernah melakukan chained `.replace(/\\n/g, '\n')...replace(/\\\\/g, '\\')` pada string YAML—pola itu merusak setiap perintah LaTeX seperti `\theta` -> `\<TAB>heta`, `\nabla` -> `\<NEWLINE>abla`, `\rho` -> `\<CR>ho`! Wajib single-pass unescape atau parser YAML standar.

### 2.2. Skema Latihan Soal (`.silicon/practice/questions/*.json` — `app-spec.md`, `practiceJson.js`, & `practiceParser.js`)
Sesuai `notebook-app/app-spec.md`, **Latihan Soal** mendukung:
- **Gaya soal:** `to_the_point` (langsung) atau `long_form` (teks panjang / studi skenario).
- **Multi-lapis `sub_questions` rekursif** (`a -> i -> 1 -> ...`) untuk soal beranak.
- **4 Tipe Jawaban:**
  1. `multiple_choice` — **5 opsi jawaban (`A`–`E`)** yang dirender dalam urutan terurut `A` -> `E`.
  2. `numeric` — Isian bilangan (mendukung integer, desimal `.`/`,`, negatif, notasi ilmiah, dan pecahan `a/b`) yang dapat diverifikasi oleh komputasi matematika aman (tanpa `node:vm`!).
  3. `short_text` — Jawaban teks singkat.
  4. `markdown_text` — Jawaban teks panjang berformat Markdown + LaTeX (dengan tab Tulis/Pratinjau).
- **Tingkat Kesulitan `1–10`:**
  - `1–5` (Normal): dapat di-generate AI (`MAX_AI_PRACTICE_DIFFICULTY = 5`).
  - `6–10` (Lanjutan / Masokis hingga setara Olimpiade Internasional): **hanya** berasal dari impor soal buatan manusia atau OCR.
- **Penyimpanan Kanonis JSON (`schemaVersion: 1`, `kind: "questions"`):**
  Setiap soal disimpan sebagai satu berkas `.json` di `.silicon/practice/questions/<slug>.json` dengan objek `meta` dan pohon rekursif `question` (`answer:` tunggal per leaf + `sub_questions:`). Seluruh field teks (`prompt`, `options`, `hint`, `value`, `explanation`) tetap menyimpan string Markdown + `$LaTeX# Rule 03: Markdown Parsing, Question/Coding Syntax, & Safe Content Rendering

> Mengacu pada [`notebook-app/syntax.md`](../notebook-app/syntax.md), [`notebook-app/app-spec.md`](../notebook-app/app-spec.md), dan implementasi aktual di `src/renderer/src/lib/markdown/` serta `src/main/practiceParser.js`.

## 1. Satu Pipeline Markdown + KaTeX + Syntax Highlighting Terpusat

- **Single Source of Truth:** Jangan menduplikasi inisialisasi `MarkdownIt` + `KaTeX` + `highlight.js` secara terpisah di `noteSerializer.js`, `AiFieldCreationChat.svelte`, dan `FieldRoadmapView.svelte`. Konsolidasikan ke satu modul renderer bersama yang memiliki LRU cache terbatas dan kebijakan sanitasi seragam.
- **Konfigurasi Keamanan Wajib pada Pipeline Rendering:**
  1. `new MarkdownIt({ html: false, linkify: true, ... })` — raw HTML selalu dinonaktifkan.
  2. **Override `md.validateLink`:** Hanya izinkan tautan berprotokol `http:`, `https:`, atau anchor `#`. Tolak path relatif (`/Windows/...`), protocol-relative (`//attacker/...`), `file:`, `javascript:`, `data:`, dan `ftp:`.
  3. **KaTeX:** Selalu set `trust: false` dan gunakan LRU cache terbatas (`mathUtils.js`).
  4. **Syntax Highlighting:** Gunakan `highlight.js/lib/core` dengan daftar bahasa terdaftar secara eksplisit (`codeHighlight.js`) agar bundle tetap ramping; selalu escape fallback plaintext.
  5. **Anti-XSS pada `{@html}` & `innerHTML`:**
     - **DILARANG KERAS** menyisipkan teks mentah pengguna (`block.textContent`, hasil regex shortcut `# `, `- [ ] `, `> `, atau `initialText`) langsung ke `innerHTML` di `NoteWysiwygEditor.svelte`—selalu gunakan `escapeHtml()` atau buat node via `document.createElement` + `textContent`.
     - Hindari substitusi placeholder sentinel statis (`@@...@@`) pasca-render yang dapat menembus atribut HTML (`href="..."`, `alt="..."`). Gunakan aturan token inline/block `markdown-it` atau nonce acak per render yang hanya mengganti teks di luar tag/atribut HTML, dan terapkan sanitasi HTML defensif (mis. DOMPurify dengan allowlist KaTeX/MathML) pada sink `{@html}`.
     - Konversi task list (`- [ ]` / `- [x]`) wajib dilakukan sebagai plugin token `markdown-it` agar nested list tidak rusak oleh regex HTML non-greedy.

---

## 2. Frontmatter Catatan & Komponen Soal/Coding

### 2.1. Properti Catatan (`**/*.md` di Workspace, di luar `.silicon/`)
```markdown
---
title: Judul Catatan
tags:
  - Field A
  - Field B
links:
  - Konsep Terkait
---
```
- Ditampilkan sebagai *metadata property pills* interaktif di atas kanvas WYSIWYG (bukan YAML mentah), dan mendukung penulisan bebas di root workspace maupun sub-folder bertingkat (`a folder/SubTopic/Node.md`).
- **Standarisasi Parser YAML:** Hindari menduplikasi parser/escaper YAML tulisan tangan di banyak file (`practiceParser.js`, `noteSerializer.js`, `noteService.js`, `settingsService.js`, `index.js`). Gunakan library YAML standar (`yaml` / `js-yaml`) atau satu modul utilitas YAML teruji yang **benar menangani backslash ganda LaTeX**.
  - **Waspada Bug Backslash LaTeX:** Jangan pernah melakukan chained `.replace(/\\n/g, '\n')...replace(/\\\\/g, '\\')` pada string YAML—pola itu merusak setiap perintah LaTeX seperti `\theta` -> `\<TAB>heta`, `\nabla` -> `\<NEWLINE>abla`, `\rho` -> `\<CR>ho`! Wajib single-pass unescape atau parser YAML standar.

### 2.2. Skema Latihan Soal (`.silicon/practice/questions/*.json` — `app-spec.md`, `practiceJson.js`, & `practiceParser.js`)
Sesuai `notebook-app/app-spec.md`, **Latihan Soal** mendukung:
- **Gaya soal:** `to_the_point` (langsung) atau `long_form` (teks panjang / studi skenario).
- **Multi-lapis `sub_questions` rekursif** (`a -> i -> 1 -> ...`) untuk soal beranak.
- **4 Tipe Jawaban:**
  1. `multiple_choice` — **5 opsi jawaban (`A`–`E`)** yang dirender dalam urutan terurut `A` -> `E`.
  2. `numeric` — Isian bilangan (mendukung integer, desimal `.`/`,`, negatif, notasi ilmiah, dan pecahan `a/b`) yang dapat diverifikasi oleh komputasi matematika aman (tanpa `node:vm`!).
  3. `short_text` — Jawaban teks singkat.
  4. `markdown_text` — Jawaban teks panjang berformat Markdown + LaTeX (dengan tab Tulis/Pratinjau).
- **Tingkat Kesulitan `1–10`:**
  - `1–5` (Normal): dapat di-generate AI (`MAX_AI_PRACTICE_DIFFICULTY = 5`).
  - `6–10` (Lanjutan / Masokis hingga setara Olimpiade Internasional): **hanya** berasal dari impor soal buatan manusia atau OCR.
 utuh tanpa risiko kerusakan escape YAML. Parser legacy (`~~~question` / `answers: [...]`) tetap dipertahankan di `practiceParser.js` untuk impor dan migrasi otomatis dari `.md` lama ke `.json`.

```markdown
~~~question
style: long_form       # to_the_point | long_form
difficulty: 3          # 1-5 (AI) | 6-10 (impor manusia / OCR)
field: Struktur Data dan Algoritma
prompt: |
  Deskripsi masalah (mendukung **Markdown**, rumus $LaTeX$, dan blok kode).
sub_questions:
  - id: sq_a
    label: a
    prompt: |
      Sub-pertanyaan pertama...
    answer:
      type: multiple_choice   # multiple_choice | numeric | short_text | markdown_text
      status: unanswered      # unanswered | correct | incorrect
      selected: null          # A | B | C | D | E
      options:
        A: "Opsi A"
        B: "Opsi B"
        C: "Opsi C"
        D: "Opsi D"
        E: "Opsi E"
      explanation: |
        Penjelasan evaluasi (diisi setelah jawaban dinilai)
~~~
```

### 2.3. Skema Latihan Coding (`.silicon/practice/coding/<slug>/problem.json` — `app-spec.md`)
- Mendukung 2 mode:
  1. **`implementation` (LeetCode-Style):** Template kode untuk dilengkapi pelajar + test case (visible & hidden).
  2. **`debugging` (2-Tahap):** Pelajar wajib mengidentifikasi akar penyebab bug terlebih dahulu (`bugIdentification` gate) sebelum editor perbaikan kode dibuka.
- Mendukung `languageMode`: **`restricted`** (dikunci pada satu/beberapa bahasa) atau **`free`** (bebas memilih dari bahasa yang didukung).
- Setiap tantangan coding disimpan dalam subdirektori terisolasi `.silicon/practice/coding/<slug>/` berisi `problem.json` (`schemaVersion: 1`, `kind: "coding"`, `meta`, `descriptionMarkdown`, `spec`) dan direktori kode solusi `.silicon/practice/coding/<slug>/solutions/<solutionFile>`. Berkas `.md` (`~~~coding-spec` + `_solutions/<slug>/`) dimigrasikan otomatis ke struktur folder + JSON ini.

---

## 3. Editor Catatan WYSIWYG & Source Mode (`NoteWysiwygEditor.svelte`)

- Menyediakan mode **Visual (WYSIWYG)**, **Source (Markdown bersintaks warna)**, dan **Baca (Read)** serta digunakan ulang untuk mengedit catatan maupun file `SKILL.md` (`docType: 'note' | 'skill'`).
- **Kualitas & Performa Editor:**
  - Hindari serialisasi `editorDomToMarkdown()` ganda pada setiap ketukan tombol dan hindari pemindaian `O(N^2)` (`text.slice(i)` di loop) pada `sourceHighlight.js`—gunakan sticky regex (`'y'`) atau pembaruan per-baris yang di-debounce.
  - Jangan mengganti `document.execCommand` baru untuk fitur baru—migrasi bertahap ke manipulasi `Selection`/`Range` modern yang aman.
  - Jaga agar pencarian popover wikilink tidak unmount saat user mulai mengetik (pisahkan flag visibilitas input pencarian dari nilai `wikiMenu.query`).
  - Sentralisasikan shortcut simpan (`Ctrl+S` / custom `save-note` hotkey) pada satu handler dengan save-coalescing lock agar tidak memicu 2 penulisan bersamaan.

## 4. Visualisasi Data, Persamaan, & Model 3D (Roadmap Konten)
- **KaTeX:** Aktif penuh untuk inline (`$...$`, `\(...\)`) dan display (`$$...$$`, `\[...\]`), dengan opsi pecahan inline ringkas (`compactInlineMathHover`).
- **`plotly.js` (Plot Data, Persamaan, & Radar Chart)** dan **3D Model Viewer (`*.obj` di workspace)**: Mengikuti spesifikasi `app-spec.md` & `syntax.md` saat fitur diaktifkan—gunakan tema transparan yang selaras dengan Atom One Dark/Light.

# Rule 03: Markdown Parsing, Question Syntax, & Interactive Content Rendering

> Mengacu pada [`notebook-app/syntax.md`](../notebook-app/syntax.md), [`notebook-app/ui.md`](../notebook-app/ui.md), dan [`notebook-app/functional-requirements.md`](../notebook-app/functional-requirements.md).

## 1. Pipeline Rendering Markdown
Gunakan **`markdown-it`** dengan arsitektur plugin modular di dalam aplikasi **Svelte** untuk mem-parsing file di dalam `notes/` dan `practice/`:
1. **Frontmatter Properti Catatan (`notebook-app/syntax.md`):**
   - Setiap catatan (`notes/**/*.md`) menggunakan YAML frontmatter:
     ```markdown
     ---
     title: Judul
     tags:
       - Field A
       - Field B
     ---
     ```
   - Pada tampilan editor catatan WYSIWYG, properti frontmatter ini di-render sebagai *metadata property pills* bergaya Obsidian di bawah judul catatan (bukan teks YAML mentah polos), sehingga pengguna dapat melihat atau mengelola `tags` / `Topik` secara rapi.
2. **Metadata Item Practice (`practice/{questions,coding,study_cases}/**/*.md`):**
   - Agar dapat ditampilkan, difilter, dan diurutkan pada tabel daftar latihan bergaya LeetCode, setiap item latihan menyimpan informasi `Judul`, `Bidang` (Field/Topik), `Bahasa Pmrgmn.` (opsional untuk coding/studi kasus), `Kesulitan` (`difficulty`), `status` (`unanswered` / `attempted` / `solved`), serta waktu pengumpulan terakhir (`last_submitted_at`).
   - **Jangan Ekspos Raw Frontmatter di UI:** Metadata internal file latihan hanya digunakan untuk pengindeksan tabel dan state aplikasi, jangan dirender sebagai teks mentah atau kode internal ke layar pengguna.
3. **Persamaan Matematika:**
   - Gunakan **KaTeX** (<https://katex.org/>) untuk me-render ekspresi matematika *inline* (`$...$`) dan *block* (`$$...$$`) baik di dalam catatan maupun di dalam prompt/opsi/penjelasan soal.
4. **Visualisasi Grafik Data & Persamaan:**
   - Gunakan **`plotly.js`** (<https://plotly.com/javascript/>) dengan konfigurasi layout transparan dan palet warna yang disesuaikan dengan tema **Atom One Dark / Light** untuk:
     - Me-render plot grafik data dari `assets/data-sources/*.json` atau blok data di dalam Markdown.
     - Me-render grafik persamaan variabel tunggal $y = f(x)$ maupun multivariabel $z = f(x, y)$.
     - Me-render **Radar Chart Performa Pelajar** pada Dasbor Topik/Field.
5. **Model 3D Interaktif:**
   - Gunakan komponen viewer 3D interaktif untuk me-render file model 3D dari `assets/3d-models/*.obj`.

## 2. Spesifikasi Komponen Soal Berbasis YAML Code Block (`notebook-app/syntax.md`)
> *Catatan: sintaks bisa berubah selama proses development.*

Komponen soal menggunakan **YAML Code Block** (`~~~question` atau ```` ```question ````) agar terstruktur, mendukung Markdown/LaTeX/blok kode multi-baris melalui operator `|`, serta memudahkan penambahan berbagai jenis input jawaban (`multiple_choice`, `numeric`, dll.) di dalam satu soal maupun soal tunggal:

### 1. Soal Pilihan Ganda (`multiple_choice`)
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

### 2. Soal Jawaban Angka (`numeric`)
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

### 3. Soal Gabungan / Multi-Bagian (mudah diekstensi dengan jenis jawaban baru)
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

### Aturan Implementasi Parser & Desain Komponen Svelte Soal:
1. **Dukungan `~~~question` & ```` ```question ````:** Gunakan pagar tilde (`~~~question`) sebagai format default saat serialisasi agar blok kode dengan backtick (```` ``` ````) di dalam `prompt: |` atau `explanation: |` tidak memotong blok soal.
2. **Desain Komponen Soal Profesional & Bebas Data Internal:**
   - Petakan setiap item di dalam `answers[]` berdasarkan `answer.type` ke komponen Svelte yang modular (`MultipleChoiceAnswer.svelte`, `NumericAnswer.svelte`, dll.).
   - Pengguna akhir **tidak boleh melihat sintaks mentah `~~~question` atau kode requirement (`FR-01-02`)** pada tampilan baca/latihan; yang dilihat pengguna adalah kartu soal interaktif dengan permukaan berlapis (`bg-surface`), border halus `1px`, *pill badge* kesulitan dan topik, tombol pilihan jawaban dengan indikator huruf `A`–`D`, serta *explanation callout box* bertema Atom One.
3. **Nested Markdown & KaTeX:** Seluruh teks pada `prompt`, nilai `options`, dan `explanation` wajib di-parse melalui pipeline `markdown-it` + `KaTeX`.
4. **Sinkronisasi State Jawaban:** Ketika jawaban dikirim dan dievaluasi oleh AI, perbarui nilai `status`, `selected` / `value`, dan `explanation` di dalam blok `~~~question` pada file `.md`.

## 3. Editor WYSIWYG pada Catatan
- Aplikasi wajib menyediakan editor **WYSIWYG** pada catatan bergaya Obsidian yang memungkinkan pelajar menulis dan memformat catatan secara visual langsung (heading, bold/italic, bullet list, rumus KaTeX, diagram Mermaid, link antar-node, dan embed komponen) sembari tetap menyimpan file dalam format Markdown standar (`.md`) di dalam folder `notes/`.
- Jangan pernah menampilkan kode spesifikasi seperti `FR-02-09` atau `FR-02-05` pada toolbar editor, tab, atau tombol Blurting.

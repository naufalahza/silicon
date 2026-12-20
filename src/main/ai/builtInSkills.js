import { existsSync } from 'fs'
import fs from 'fs/promises'
import { join } from 'path'
import { writeFileAtomic } from '../utils/atomicFile.js'

export const BUILT_IN_SKILL_IDS = new Set(['pseudocode', 'learn', 'create-soal'])

export const PSEUDOCODE_SKILL_MARKDOWN = `---
name: pseudocode
description: Membuat pseudocode menggunakan notasi algoritmik standar buku Algoritma dan Pemrograman karya Rinaldi Munir dengan modifikasi keyword struktur utama menjadi lowercase (program, kamus, algoritma). Gunakan skill ini saat pengguna meminta pembuatan pseudocode, konversi kode ke pseudocode, atau penulisan algoritma dalam format notasi algoritmik Rinaldi Munir.
---
# Pseudocode Rinaldi Munir

Skill ini memandu pembuatan pseudocode sesuai notasi algoritmik pada buku *Algoritma dan Pemrograman* karya Rinaldi Munir, dengan penyesuaian khusus pada tiga keyword struktur utama.

## When to Use

- Pengguna meminta dibuatkan pseudocode untuk suatu masalah, logika, atau soal pemrograman.
- Pengguna meminta konversi kode program (C, C++, Python, Java, Go, dll.) ke dalam bentuk pseudocode.
- Pengguna menyebut notasi algoritmik, format Rinaldi Munir, atau format \`program\` / \`kamus\` / \`algoritma\`.

## Aturan Modifikasi Khusus

Terapkan perubahan berikut secara konsisten pada setiap pseudocode yang dihasilkan:

- Gunakan \`program\` (lowercase), bukan \`PROGRAM\`.
- Gunakan \`kamus\` (lowercase), bukan \`DEKLARASI\`.
- Gunakan \`algoritma\` (lowercase), bukan \`ALGORITMA\`.

## Struktur dan Sintaks Standar

### 1. Kerangka Utama Program

\`\`\`pseudocode
program NamaProgram
{ Penjelasan singkat mengenai spesifikasi dan tujuan program }

kamus
{ Deklarasi konstanta, tipe bentukan, variabel, prosedur, dan fungsi }

algoritma
{ Langkah-langkah eksekusi algoritma }
\`\`\`

### 2. Komentar

- Tulis komentar di dalam kurung kurawal \`{ ... }\`.
- Sertakan komentar spesifikasi tepat di bawah baris \`program\`, \`procedure\`, atau \`function\`.

### 3. Bagian \`kamus\` (Deklarasi)

- **Tipe data dasar**: \`integer\`, \`real\`, \`char\`, \`string\`, \`boolean\`.
- **Variabel**: \`nama_var : tipe_data\` (contoh: \`x, y : integer\`).
- **Konstanta**: \`const NAMA_KONSTANTA = nilai\` (contoh: \`const PHI = 3.14\`).
- **Tipe bentukan (record)**:

\`\`\`pseudocode
type Mahasiswa : < nim : string,
                   nama : string,
                   ipk : real >
\`\`\`

- **Larik (array)**: \`tab : array [1..100] of integer\`.

### 4. Operasi Dasar di Bagian \`algoritma\`

- **Assignment (pengisian nilai)**: gunakan tanda panah kiri \`<-\` atau \`←\` (contoh: \`x ← 10\`).
- **Input**: \`read(x)\`
- **Output**: \`write(x)\`
- **Operator relasional**: \`=\`, \`≠\` (atau \`!=\`), \`<\`, \`<=\`, \`>\`, \`>=\`.
- **Operator logika**: \`and\`, \`or\`, \`not\`.
- **Operator aritmatika**: \`+\`, \`-\`, \`*\`, \`/\`, \`div\` (pembagian bulat), \`mod\` (sisa bagi).
- **Operator pointer dan dereference**: \`->\` atau \`→\.

### 5. Percabangan (Kondisional)

- **If-Then-Else**:

\`\`\`pseudocode
if <kondisi> then
    <aksi_1>
else
    <aksi_2>
endif
\`\`\`

- **Depend On (Case)**:

\`\`\`pseudocode
depend on (<ekspresi>)
    <nilai_1> : <aksi_1>
    <nilai_2> : <aksi_2>
    otherwise : <aksi_default>
enddepend
\`\`\`

### 6. Pengulangan (Looping)

- **For**:

\`\`\`pseudocode
for i ← 1 to N do
    <aksi>
endfor
\`\`\`

(Gunakan \`downto\` untuk pengulangan menurun.)

- **While**:

\`\`\`pseudocode
while <kondisi> do
    <aksi>
endwhile
\`\`\`

- **Repeat-Until**:

\`\`\`pseudocode
repeat
    <aksi>
until <kondisi>
\`\`\`

### 7. Prosedur dan Fungsi

- **Prosedur** (sertakan mode parameter \`input\`, \`output\`, atau \`input/output\`):

\`\`\`pseudocode
procedure NamaProsedur(input a : integer, output hasil : integer)
{ Spesifikasi prosedur }

kamus
{ Variabel lokal jika ada }

algoritma
    <aksi>
\`\`\`

- **Fungsi** (sertakan tipe nilai balik dengan \`->\`):

\`\`\`pseudocode
function NamaFungsi(input a : integer) -> integer
{ Spesifikasi fungsi }

kamus
{ Variabel lokal jika ada }

algoritma
    <aksi>
    return <nilai>
\`\`\`

## Steps

1. Pahami masalah atau kode sumber yang diberikan pengguna.
2. Identifikasi semua variabel, konstanta, tipe bentukan, prosedur, dan fungsi yang dibutuhkan, lalu deklarasikan seluruhnya di bagian \`kamus\`.
3. Tulis logika penyelesaian secara terstruktur di bagian \`algoritma\` menggunakan sintaks notasi algoritmik Rinaldi Munir.
4. Pastikan keyword struktur utama menggunakan \`program\`, \`kamus\`, dan \`algoritma\` dalam huruf kecil (lowercase).
5. Sajikan pseudocode di dalam blok kode yang rapi dengan indentasi yang jelas.

## Gotchas

- Jangan pernah menulis \`PROGRAM\`, \`DEKLARASI\`, atau \`ALGORITMA\` dalam huruf kapital, dan jangan gunakan kata \`deklarasi\` sebagai pengganti \`kamus\`.
- Jangan mencampur sintaks bahasa pemrograman tertentu (seperti \`print()\`, \`def\`, \`int x = 0;\`, atau kurung kurawal \`{}\` sebagai blok kode) ke dalam pseudocode.
- Pastikan setiap variabel yang dipakai di bagian \`algoritma\` sudah dideklarasikan terlebih dahulu di bagian \`kamus\`.
`

export const LEARN_SKILL_MARKDOWN = `---
name: learn
description: Memandu pelajar mempelajari topik atau bidang Software Engineering secara inkremental per kelompok node (micro-roadmap) setelah memverifikasi sumber belajar relevan, memetakan pemahaman awal (probing umum ke spesifik), dan memeriksa kesiapan fundamental dengan pilihan jalur prasyarat. Gunakan skill ini saat pengguna memanggil /learn atau mengungkapkan keinginan mempelajari suatu ilmu, topik, atau memperluas roadmap bidang.
enabled: true
tools:
  - web_search
  - read_file
---
# Pembelajaran Terstruktur & Roadmap Inkremental (/learn)

Skill ini memandu penyusunan **Bidang** dan **Roadmap inkremental per kelompok node** berbasis *Discovery-Based Learning* setara perguruan tinggi yang terintegrasi dengan *Software Engineering*, dengan prasyarat mutlak ketersediaan sumber belajar relevan sebagai patokan.

## When to Use

- Pengguna memanggil \`/learn\` atau secara eksplisit ingin mempelajari suatu ilmu, bidang, atau topik spesifik (baik membuat bidang baru maupun menambah kelompok topik baru ke bidang yang sudah ada).
- **Jangan memicu paksa** pada pertanyaan konsep biasa, diskusi umum, atau bantuan debugging yang tidak meminta pembuatan jalur belajar/roadmap.

## Prinsip & Standar Kurikulum Inkremental

### 1. Prasyarat Mutlak Sumber Belajar (Gerbang Wajib)

Pembuatan bidang dan roadmap **hanya dapat dilakukan** apabila terdapat **sumber belajar yang relevan** sebagai patokan:

- **Berkas lokal di workspace:** E-book (PDF/EPUB), slide kuliah (PPT/PPTX/PDF), catatan/silabus relevan, atau dokumen referensi lain di workspace (periksa melalui \`read_workspace_files\` atau \`@mention\` pada prompt).
- **Rujukan eksternal pada prompt:** URL website, dokumentasi resmi, kursus terbuka, artikel/paper, atau judul buku fisik (termasuk buku milik sendiri atau pinjaman perpustakaan).

**Jika tidak ada sumber belajar relevan:**

1. **Tunda pembuatan bidang & roadmap** — jangan memanggil \`propose_topic_plan\` maupun \`create_topic_field\` terlebih dahulu.
2. Gunakan \`web_search\` untuk menyajikan rekomendasi sumber belajar kredibel yang dikategorikan berdasarkan **Jenis Sumber** (Buku/E-book, Slide, Kursus, Website/Dokumentasi, Artikel/Paper, Video), **Keterlibatan Biaya** (**Gratis**, **Freemium**, **Berbayar**), serta ringkasan cakupan.
3. Ajak pelajar menambahkan berkas ke workspace atau mencantumkan sumber pilihannya (termasuk buku fisik/website) di balasan berikutnya.

### 2. Scoping Topik & Pembuatan Node Inkremental

- **Topik Luas -> Follow-up Spesifik:** Jika pelajar menyebut bidang yang luas (mis. *Struktur Data* atau *Machine Learning*) tanpa menyebut subtopik fokus, ajukan **1 pertanyaan scoping** (\`ask_user_question\`, \`kind: "preference"\`) untuk menanyakan topik spesifik mana yang ingin dipelajari lebih dulu serta materi yang sudah dikuasai.
- **Micro-Roadmap (1 Kelompok Node):** Setelah probing lolos, susun **1 kelompok node pendek** (**5–12 node** granular) yang fokus pada topik target di dalam bidang tersebut (mis. kelompok *Tree* di bidang *Struktur Data*). Tidak ada syarat minimum 50 node; roadmap tumbuh secara inkremental seiring pelajar menambah topik baru ke bidang yang sama.
- **Keterkaitan Software Engineering:** Kaitkan bidang secara eksplisit dengan *Software Engineering* pada \`se_connection\`. Tolak secara sopan jika topik sama sekali tidak berkaitan dengan ilmu komputer, matematika/sains pendukung, maupun rekayasa perangkat lunak.

### 3. Probing & Gerbang Kesiapan Fundamental (*Prerequisite Gate*)

- Ajukan **3–4 soal probing** (\`ask_user_question\`, \`kind: "probing"\`, **satu pertanyaan per giliran**) dari **umum (fundamental prasyarat) -> spesifik (topik target)**:
  - **Tahap Fundamental (1–2 soal):** Uji pemahaman prasyarat inti (termasuk prasyarat lintas bidang jika relevan, mis. *Kalkulus* untuk *Machine Learning*, atau *Pointer/Rekursi* untuk *Tree*).
  - **Tahap Spesifik (1–2 soal):** Jika fundamental memadai, uji pemahaman pada topik target untuk menentukan titik awal dan \`mastery\`.
- **Aturan Soal Probing:** Segar, acak, variatif, default 5 opsi (\`A\`–\`E\`, atau minimal 2 opsi bila sesuai), sertakan \`correct_key\`, \`explanation\` 1–2 kalimat, \`show_idontknow: true\`, dan opsi hanya berisi \`key\` & \`title\` netral tanpa \`description\`. **Variansi Rendah & Format Markdown:** Panjang teks, struktur kalimat, dan detail seluruh opsi wajib seragam (jawaban benar **dilarang** lebih panjang atau lebih spesifik daripada pengecoh), serta tulis \`title\` dalam sintaks Markdown yang konsisten (mis. \`\\\`kode\\\`\`, \`**tebal**\`, \`$LaTeX$\`). Bila pelajar menyertakan \`working_process\` (diketahui, ditanya, langkah penyelesaian), gunakan untuk mengevaluasi kedalaman penalaran (membedakan pemahaman sejati vs tebakan).
- **Gerbang Fundamental (*Prerequisite Gate*):** Jika pelajar **belum memahami fundamental prasyarat** (salah pada konsep dasar, memilih belum tahu, atau \`working_process\` menunjukkan miskonsepsi fundamental), **hentikan probing lebih awal** dan **tolak pembuatan roadmap topik target terlebih dahulu**. Jelaskan celah fundamentalnya secara suportif lalu sajikan **pilihan interaktif** (\`ask_user_question\`, \`kind: "preference"\`), misalnya:
  - Membuat kelompok roadmap fundamental di tahap prasyarat pada bidang yang sama (untuk prasyarat intra-bidang), atau
  - Membuat bidang & roadmap prasyarat terpisah terlebih dahulu (untuk prasyarat lintas bidang, mis. *Kalkulus*), atau
  - Memilih topik lain yang lebih sesuai kesiapan saat ini.
- **Alur Langsung:** Jika sumber belajar relevan sudah tersedia dan pelajar secara eksplisit meminta langsung dibuatkan tanpa tanya jawab, lewati probing dan susun 1 kelompok roadmap fokus untuk topik tersebut.

### 4. Standar Node & Rujukan Resource Pelajar

- Setiap node mewakili **satu konsep spesifik** (judul 3–7 kata), memiliki \`group\` (nama kelompok topik), \`level\` (\`Fondasi\`, \`Inti\`, \`Terapan\`, \`Lanjutan\`), \`mastery\`, \`description\` 1 kalimat padat, dan \`links\` (struktur DAG asiklik).
- **Prioritaskan Resource Pelajar pada \`references\`:**
  - Jika pelajar memiliki **berkas relevan di workspace**, jadikan berkas tersebut sebagai rujukan node dengan \`source_kind: "workspace"\`, \`workspace_path: "<path relatif>"\`, dan opsional \`locator\` (mis. \`"Bab 12"\` / \`"Hal. 45"\`).
  - Jika pelajar mencantumkan **link situs di prompt**, jadikan link tersebut sebagai rujukan utama (\`source_kind: "external"\`, \`url\`) tanpa perlu \`web_search\` berulang.

## Steps

1. **Verifikasi Relevansi & Sumber Belajar:** Periksa prompt (URL, buku fisik, \`@mention\`) dan isi workspace via \`read_workspace_files\`. Jika belum ada sumber relevan, gunakan \`web_search\` untuk memberi rekomendasi terkategori lalu berhenti.
2. **Scoping & Probing (Umum -> Spesifik):** Jika topik terlalu luas, tanyakan subtopik fokus & pengetahuan yang sudah dimiliki. Lanjutkan probing fundamental -> spesifik. Bila fundamental belum siap, aktifkan *Prerequisite Gate* dengan pilihan interaktif.
3. **Susun 1 Kelompok Roadmap:** Panggil \`propose_topic_plan\` **satu kali** berisi **5–12 node** granular dalam 1 kelompok tematik (atau lebih hanya bila pelajar secara eksplisit meminta cakupan lebih luas), lengkap dengan rujukan dari resource workspace/prompt pelajar.
4. **Simpan / Perluas Bidang:** Setelah dikonfirmasi (atau diminta langsung), panggil \`create_topic_field({ field_name })\` tanpa mengulang array \`modules\`. Jika bidang sudah ada, kelompok node baru akan digabungkan secara inkremental tanpa menghapus progres lama.

## Gotchas

- **Dilarang keras** membuat bidang atau roadmap apabila belum ada sumber belajar relevan.
- **Dilarang keras** membuat folder atau berkas catatan Markdown (\`.md\`) secara otomatis saat membentuk bidang; catatan hanya dibuat bila diminta eksplisit.
- **Jangan** memaksakan pembuatan 50+ node sekaligus dalam satu giliran; bangun secara inkremental per kelompok topik.
- **Notasi Matematika:** Gunakan LaTeX langsung (\`$...$\` inline, \`$$...$$\` blok); jangan membungkus LaTeX di dalam backtick atau blok kode.
- **Privasi Internal:** Jangan menyebut kode spesifikasi internal, path konfigurasi tersembunyi, atau detail sistem developer.
`

export const CREATE_SOAL_SKILL_MARKDOWN = `---
name: create-soal
description: Merancang dan menyimpan latihan soal terstruktur (soal langsung to-the-point maupun studi kasus teks panjang bersub-soal rekursif) serta latihan coding (mode implementasi atau debugging 2-tahap) setara perguruan tinggi dengan tingkat kesulitan AI ketat pada level 1 hingga 5. Gunakan skill ini saat pengguna meminta pembuatan soal latihan, kuis evaluasi, atau tantangan pemrograman.
enabled: true
tools:
  - read_file
  - write_file
  - web_search
---
# Pembuatan Latihan Soal & Latihan Coding

Skill ini memandu perancangan dan penyimpanan latihan evaluasi pembelajaran *Software Engineering* berkualitas setara perguruan tinggi ke halaman Latihan workspace menggunakan \`create_practice_soal\`.

## When to Use

- Pengguna memanggil \`/create-soal\` atau meminta dibuatkan latihan soal, kuis, studi kasus bertingkat, maupun soal pemrograman dan debugging.
- Pengguna ingin menguji pemahaman atas topik tertentu atau catatan materi yang ada di workspace.
- Dapat dijalankan sendiri maupun bersamaan dengan \`/learn\` dalam percakapan yang sama.

## Spesifikasi Kategori & Format Latihan

### 1. Skala Tingkat Kesulitan AI (Ketat: Level 1–5)

AI **hanya** diizinkan menyusun latihan pada rentang bilangan bulat **1 sampai 5**:

| Level | Kategori | Fokus Pengujian |
| :---: | :--- | :--- |
| **1** | Pengenalan Dasar | Definisi inti, identifikasi konsep dasar, penerapan tunggal langsung |
| **2** | Pemahaman Konsep | Hubungan antarkonsep, interpretasi perilaku, contoh terapan ringan |
| **3** | Aplikasi Standar | Penyelesaian masalah tipikal kuliah, perhitungan atau implementasi baku |
| **4** | Analisis Mendalam | Evaluasi kasus tepi, analisis kompleksitas/trade-off, sintesis multi-langkah |
| **5** | Persiapan Ujian Sarjana | Masalah komprehensif setara UTS/UAS perguruan tinggi yang menuntut penalaran utuh |

*(Level 6–10 hanya diperuntukkan bagi impor soal buatan manusia entah dari textbook/website/course — AI dilarang keras menetapkan kesulitan di atas 5.)*

### 2. Kategori Latihan Soal (\`category: "questions"\`)

- **Gaya Soal (\`style\`):**
  - \`to_the_point\`: satu pertanyaan langsung dengan objek \`answer\` utama.
  - \`long_form\`: teks konteks atau studi kasus terstruktur dengan \`sub_questions\` bertingkat secara rekursif (mis. \`a, b, c\` -> \`i, ii\` -> \`1, 2\`).
- **Tipe Jawaban (\`answer.type\`):**
  - \`multiple_choice\`: **wajib tepat 5 opsi (\`A\`, \`B\`, \`C\`, \`D\`, \`E\`)** dalam **format Markdown valid** (gunakan inline code \`\\\`...\\\`\` untuk identifier/keyword seperti \`\\\`#include\\\`\` atau \`\\\`kuadrat()\\\`\`, penekanan \`**...**\`, blok kode bila membandingkan cuplikan kode, serta LaTeX \`$...$\` langsung tanpa backtick). **Variansi Rendah & Kalibrasi Kesulitan:** Kelima opsi wajib memiliki panjang teks, struktur gramatikal, dan kedalaman detail yang seragam (jawaban benar **dilarang** lebih panjang/lengkap/spesifik daripada pengecoh). Semakin tinggi \`difficulty\` (1 -> 5), perkecil variansi antara jawaban benar dan pengecoh (level 1: selisih panjang <= ~20% dengan miskonsepsi jelas; level 2: <= ~15% dengan terminologi setara; level 3: <= ~12% dengan kesalahan langkah realistis; level 4–5: panjang, struktur, dan bobot klausa nyaris identik, pengecoh hanya berbeda pada *edge case*, asumsi, atau nuansa teknis halus sehingga tetap menantang meski pelajar sudah memahami konsepnya). **Tidak ada** opsi "Saya tidak tahu".
  - \`numeric\`: jawaban angka, desimal, pecahan, atau notasi ilmiah — **wajib** menyertakan \`hint\` format atau satuan jawaban.
  - \`short_text\`: jawaban tekstual ringkas dan presisi.
  - \`markdown_text\`: jawaban uraian, pembuktian, atau analisis yang mendukung Markdown & LaTeX.
- **Bahasa Pemrograman (\`language\`):** Isi hanya bila soal menguji bahasa tertentu; kosongkan \`""\` bila agnostik bahasa.
- **Bidang Ilmu (\`field\`):** Opsional — isi jika latihan terhubung ke bidang tertentu; kosongkan \`""\` bila tidak ada bidang yang cocok.

### 3. Kategori Latihan Coding (\`category: "coding"\`)

- **Mode Latihan (\`coding_mode\`):**
  - \`implementation\`: melengkapi kerangka solusi untuk algoritma, struktur data, atau perancangan program sesuai spesifikasi dan test case.
  - \`debugging\`: **alur 2 tahap** — Tahap 1 mewajibkan \`bug_identification\` (identifikasi akar penyebab bug via \`markdown_text\`, \`multiple_choice\` 5 opsi \`A\`–\`E\`, atau \`short_text\`) sebelum editor dibuka pada Tahap 2 untuk memperbaiki 1–2 bug tersembunyi di \`starter_code\`.
- **Kebijakan Bahasa (\`language_mode\`):**
  - \`free\`: bahasa bebas (cocok untuk soal algoritma/struktur data agnostik bahasa).
  - \`restricted\`: dibatasi ke daftar \`allowed_languages\` (cocok untuk latihan bahasa spesifik dan **wajib** untuk mode \`debugging\`).
- **Kelengkapan Wajib Latihan Coding:**
  - \`description_markdown\`: memuat Latar Belakang/Spesifikasi, Format Input, Format Output, Batasan, serta minimal **2 Contoh Input/Output**.
  - \`starter_code\`: kerangka kode tanpa bocoran solusi (atau kode dengan 1–2 bug untuk \`debugging\`), **wajib** menyertakan komentar penanda area yang tidak boleh diubah (\`# Jangan ubah bagian di atas/bawah baris ini\` atau \`// ...\`) serta **type hint eksplisit** pada fungsi, parameter, return type, dan variabel kunci.
  - \`test_cases\`: minimal **4 test case** — sekurang-kurangnya **2 visible** (\`is_hidden: false\`) dan **2 hidden** (\`is_hidden: true\`) yang mencakup kasus tepi (*edge cases*).
  - \`hints\`: opsional 1–3 petunjuk pendekatan bertahap tanpa membocorkan solusi akhir.

## Steps

1. **Identifikasi Topik & Sumber:** Tentukan bidang, subtopik, dan tujuan pembelajaran dari prompt pelajar. Gunakan \`read_workspace_files\` bila pelajar merujuk catatan workspace, atau \`web_search\` bila perlu verifikasi teknis.
2. **Klarifikasi Spesifikasi yang Belum Lengkap:** Sebelum membuat latihan, periksa informasi apa yang masih belum disebutkan pelajar:
   - Kategori & gaya latihan (\`to_the_point\`, \`long_form\`, atau \`coding\` beserta \`coding_mode\` & \`language_mode\`).
   - Tipe jawaban (untuk Latihan Soal: Pilihan Ganda 5 opsi, Isian Bilangan, Isian Singkat, Teks Markdown, atau Campuran pada sub-soal).
   - Tingkat kesulitan (1 sampai 5).
   Ajukan **hanya** detail penting yang belum disebutkan melalui \`ask_user_question\` (\`kind: "clarification"\`, **satu pertanyaan per giliran**, tanpa mengulang daftar opsi di teks balasan). Jika seluruh detail sudah tersedia atau pelajar meminta langsung dibuatkan, lanjutkan langsung ke langkah 3.
3. **Rancang & Validasi Kualitas Soal:** Susun pernyataan soal yang jelas, tajam, bebas ambiguitas, dan teruji kebenaran teknis maupun matematisnya.
4. **Simpan ke Halaman Latihan:** Panggil \`create_practice_soal\` dengan parameter lengkap dan \`difficulty\` bilangan bulat **1–5**. Panggil lebih dari sekali bila pelajar meminta beberapa latihan sekaligus.
5. **Ringkasan Pasca-Pembuatan:** Sampaikan ringkasan singkat latihan yang tersimpan (judul, bidang/subtopik, kategori, dan tingkat kesulitan) tanpa membocorkan kunci jawaban.

## Gotchas

- **Dilarang keras** menetapkan \`difficulty\` di atas \`5\`.
- **Dilarang** membocorkan kunci jawaban maupun solusi penuh di dalam teks soal, opsi jawaban, \`starter_code\`, atau \`hint\`.
- **Dilarang** menyertakan opsi "Saya tidak tahu" pada \`multiple_choice\` latihan soal; selalu sediakan tepat 5 opsi (\`A\`, \`B\`, \`C\`, \`D\`, \`E\`) dalam format Markdown dengan panjang, struktur, dan detail seragam (variansi rendah yang makin ketat di level 4–5 agar jawaban benar tidak mencolok).
- **Notasi Matematika:** Tulis rumus, simbol variabel, dan kompleksitas langsung dengan LaTeX (\`$...$\` inline, \`$$...$$\` blok); jangan pernah membungkus ekspresi LaTeX dengan backtick atau blok kode.
- **Mode Debugging:** Pastikan \`language_mode\` bernilai \`"restricted"\`, \`bug_identification\` terisi lengkap, dan bug di \`starter_code\` benar-benar realistis serta teruji oleh \`test_cases\`.
- **Privasi Internal:** Jangan menyebut kode spesifikasi internal, path konfigurasi tersembunyi, atau detail sistem developer dalam teks soal maupun balasan.
`

export const BUILT_IN_SKILL_SPECS = [
  {
    id: 'pseudocode',
    content: PSEUDOCODE_SKILL_MARKDOWN,
    legacyMarkers: ['Gunakan notasi algoritmik standar saat membantu pelajar merancang solusi.']
  },
  {
    id: 'learn',
    content: LEARN_SKILL_MARKDOWN,
    legacyMarkers: [
      'dan opsi hanya berisi `key` & `title` netral tanpa `description`. Bila pelajar menyertakan'
    ]
  },
  {
    id: 'create-soal',
    content: CREATE_SOAL_SKILL_MARKDOWN,
    legacyMarkers: [
      '# Skill /create-soal',
      'Identifikasi topik/materi yang diminta pelajar dari prompt /create-soal.',
      '- `multiple_choice`: **wajib tepat 5 opsi (`A`, `B`, `C`, `D`, `E`)** yang setara, masuk akal, dan netral. **Tidak ada** opsi "Saya tidak tahu".'
    ]
  }
]

const LEGACY_CREATE_FIELD_MARKERS = [
  '# Skill /create-field',
  '# Pembuatan Bidang & Roadmap Pembelajaran',
  'Aktifkan penuh alur pembuatan bidang baru dan kaitkan topik yang diminta secara eksplisit dengan Software Engineering.',
  '### 2. Validasi Kecukupan Sumber Belajar'
]

const LEGACY_INTERACTIVE_DESIGN_MARKER =
  'Bantu pelajar memahami konsep abstrak melalui visualisasi data dan persamaan.'

const LEGACY_DEFAULT_AGENT_SIGNATURES = new Map([
  [
    'TEACHING_AGENT.md',
    'Bertugas menyusun kurikulum/silabus setara pendidikan perguruan tinggi'
  ],
  [
    'RESEARCH_AGENT.md',
    'Bertugas meneliti setiap topik/materi secara mendalam'
  ],
  [
    'CODING_AGENT.md',
    'Bertugas merancang soal latihan coding beserta test case'
  ],
  [
    'EVALUATION_AGENT.md',
    'Bertugas membuat soal latihan terstruktur (JSON) dari catatan'
  ]
])

/**
 * Menyinkronkan built-in SKILL.md di workspace saat inisialisasi:
 * - Menulis skill bawaan (pseudocode, learn, create-soal) jika belum ada
 *   atau masih memakai template bawaan versi lama (tanpa menimpa kustomisasi user).
 * - Membersihkan skill bawaan lama `interactive-design`, `create-field`, & folder `.silicon/ai/agents/`
 *   hanya bila masih berisi file bawaan lama yang belum dimodifikasi pengguna.
 */
export async function syncWorkspaceBuiltInSkills(workspacePath) {
  const skillsRoot = join(workspacePath, '.silicon', 'ai', 'skills')
  await fs.mkdir(skillsRoot, { recursive: true })

  for (const spec of BUILT_IN_SKILL_SPECS) {
    const skillDir = join(skillsRoot, spec.id)
    const skillPath = join(skillDir, 'SKILL.md')
    await fs.mkdir(skillDir, { recursive: true })

    let shouldWrite = !existsSync(skillPath)
    if (!shouldWrite) {
      try {
        const existing = await fs.readFile(skillPath, 'utf-8')
        if (spec.legacyMarkers.some((marker) => existing.includes(marker))) {
          shouldWrite = true
        }
      } catch {
        shouldWrite = true
      }
    }

    if (shouldWrite) {
      await writeFileAtomic(skillPath, spec.content, { encoding: 'utf-8' })
    }
  }

  // Bersihkan skill create-field bawaan lama hanya bila belum dikustomisasi pengguna
  const legacyCreateFieldDir = join(skillsRoot, 'create-field')
  if (existsSync(legacyCreateFieldDir)) {
    try {
      const entries = await fs.readdir(legacyCreateFieldDir, { withFileTypes: true })
      const isEmpty = entries.length === 0
      let isDefaultOnly = isEmpty
      if (entries.length === 1 && entries[0].isFile() && entries[0].name === 'SKILL.md') {
        const raw = await fs.readFile(join(legacyCreateFieldDir, 'SKILL.md'), 'utf-8')
        if (LEGACY_CREATE_FIELD_MARKERS.some((marker) => raw.includes(marker))) {
          isDefaultOnly = true
        }
      }
      if (isDefaultOnly) {
        await fs.rm(legacyCreateFieldDir, { recursive: true, force: true })
      }
    } catch {
      // Abaikan jika gagal membersihkan direktori legacy
    }
  }

  // Bersihkan skill interactive-design lama hanya bila isinya masih default bawaan
  const legacyInteractiveDir = join(skillsRoot, 'interactive-design')
  if (existsSync(legacyInteractiveDir)) {
    try {
      const entries = await fs.readdir(legacyInteractiveDir, { withFileTypes: true })
      const isEmpty = entries.length === 0
      let isDefaultOnly = isEmpty
      if (entries.length === 1 && entries[0].isFile() && entries[0].name === 'SKILL.md') {
        const raw = await fs.readFile(join(legacyInteractiveDir, 'SKILL.md'), 'utf-8')
        if (raw.includes(LEGACY_INTERACTIVE_DESIGN_MARKER)) {
          isDefaultOnly = true
        }
      }
      if (isDefaultOnly) {
        await fs.rm(legacyInteractiveDir, { recursive: true, force: true })
      }
    } catch {
      // Abaikan jika gagal membersihkan direktori legacy
    }
  }

  // Bersihkan folder .silicon/ai/agents/ lama hanya bila kosong atau hanya berisi file default lama
  const legacyAgentsDir = join(workspacePath, '.silicon', 'ai', 'agents')
  if (existsSync(legacyAgentsDir)) {
    try {
      const entries = await fs.readdir(legacyAgentsDir, { withFileTypes: true })
      let allLegacyDefaults = true
      for (const entry of entries) {
        if (!entry.isFile()) {
          allLegacyDefaults = false
          break
        }
        const expectedMarker = LEGACY_DEFAULT_AGENT_SIGNATURES.get(entry.name)
        if (!expectedMarker) {
          allLegacyDefaults = false
          break
        }
        const raw = await fs.readFile(join(legacyAgentsDir, entry.name), 'utf-8')
        if (!raw.includes(expectedMarker)) {
          allLegacyDefaults = false
          break
        }
      }
      if (allLegacyDefaults) {
        await fs.rm(legacyAgentsDir, { recursive: true, force: true })
      }
    } catch {
      // Abaikan jika gagal membersihkan direktori legacy
    }
  }
}

import { existsSync } from 'fs'
import fs from 'fs/promises'
import { join } from 'path'
import { writeFileAtomic } from '../utils/atomicFile.js'

export const BUILT_IN_SKILL_IDS = new Set(['pseudocode', 'create-field', 'create-soal'])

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

export const CREATE_FIELD_SKILL_MARKDOWN = `---
name: create-field
description: Merancang Bidang ilmu dan Roadmap kurikulum Software Engineering setara perguruan tinggi (minimal 50 node materi granular dalam struktur DAG bercabang) setelah memverifikasi keberadaan sumber belajar relevan, lengkap dengan rekomendasi sumber belajar terkategori bila belum tersedia serta pemetaan pemahaman awal (probing) yang variatif. Gunakan skill ini saat pengguna meminta pembuatan bidang belajar baru, silabus terstruktur, atau peta kurikulum yang dikaitkan dengan Software Engineering.
enabled: true
tools:
  - web_search
  - read_file
---
# Pembuatan Bidang & Roadmap Pembelajaran

Skill ini memandu penyusunan **Bidang** dan **Roadmap kurikulum** berbasis *Discovery-Based Learning* setara perguruan tinggi yang terintegrasi secara eksplisit dengan *Software Engineering*, dengan prasyarat mutlak ketersediaan sumber belajar relevan sebagai patokan.

## When to Use

- Pengguna memanggil \`/create-field\` atau meminta pembuatan bidang ilmu, mata kuliah, maupun roadmap belajar baru.
- Pengguna ingin memetakan kurikulum terstruktur dari fondasi hingga tingkat lanjut lengkap dengan referensi kredibel dan alur prasyarat.
- **Jangan memicu paksa** pada pertanyaan konsep biasa, diskusi umum, atau bantuan debugging yang tidak meminta pembuatan bidang.

## Prinsip & Standar Kurikulum

### 1. Prasyarat Mutlak Sumber Belajar (Gerbang Wajib)

Pembuatan bidang dan roadmap **hanya dapat dilakukan** apabila terdapat **sumber belajar yang relevan** sebagai patokan, berupa:

- **Berkas lokal di workspace:** E-book (PDF/EPUB), materi slide kuliah (PPT/PPTX/PDF), catatan/silabus relevan, atau dokumen referensi lain yang tersedia di workspace (periksa melalui \`read_workspace_files\` atau \`@mention\` pada prompt).
- **Rujukan eksternal yang dicantumkan pada prompt:** URL website, dokumentasi resmi, kursus terbuka, artikel/paper, atau judul buku fisik (termasuk buku yang dimiliki sendiri atau dipinjam dari perpustakaan).

**Jika tidak ada sumber belajar relevan** (baik di workspace maupun dicantumkan pelajar pada prompt):

1. **Tunda pembuatan bidang & roadmap** — jangan memanggil \`propose_topic_plan\` maupun \`create_topic_field\` terlebih dahulu (meskipun pelajar meminta langsung dibuatkan).
2. Gunakan \`web_search\` untuk meneliti dan **menyediakan daftar rekomendasi sumber belajar yang relevan, kredibel, dan terstruktur**, dikategorikan secara jelas berdasarkan:
   - **Jenis Sumber:** Buku / E-book, Slide / Materi Kuliah, Kursus Terbuka (OCW/MOOC), Website / Dokumentasi Resmi, Artikel / Paper, Video Pembelajaran, dll.
   - **Keterlibatan Biaya:** **Gratis**, **Freemium**, atau **Berbayar**.
   - **Atribut Pendukung:** Tingkat kesulitan (Pemula / Menengah / Lanjutan), bahasa, ringkasan cakupan, serta tautan resmi bila tersedia.
3. Ajak pelajar untuk menambahkan berkas sumber belajar ke workspace atau mencantumkan sumber belajar pilihan mereka (termasuk buku fisik/perpustakaan atau website) di balasan berikutnya agar pembuatan bidang dan roadmap dapat dilanjutkan.

### 2. Keterkaitan dengan Software Engineering

- Kaitkan setiap bidang secara eksplisit dengan praktik, fondasi teoretis, atau arsitektur *Software Engineering* dalam ringkasan \`se_connection\`.
- Tolak secara sopan apabila topik yang diminta sama sekali tidak relevan dengan ilmu komputer, matematika/sains pendukung, maupun rekayasa perangkat lunak.

### 3. Pemetaan Pemahaman Awal (Probing)

- Setelah prasyarat sumber belajar terpenuhi, ajukan **1 pertanyaan preferensi belajar** (\`ask_user_question\`, \`kind: "preference"\`) mengenai fokus, tujuan, atau bahasa pemrograman yang diinginkan, dilanjutkan **3–5 soal probing** (\`kind: "probing"\`, **satu pertanyaan per giliran**).
- Setiap soal probing **wajib**:
  - Segar, acak, dan variatif di setiap sesi — hindari soal klise buku teks yang berulang; variasikan skenario rekayasa, nilai numerik, dan dimensi kognitif (konsep, analisis, trace, edge case, trade-off).
  - Menggunakan **default 5 opsi (\`A\`–\`E\`)**, atau jumlah opsi lain minimal 2 bila lebih sesuai konteks soal, dengan posisi kunci jawaban yang diacak.
  - Menyertakan \`correct_key\`, \`explanation\` ringkas (1–2 kalimat), dan \`show_idontknow: true\`.
  - Menjaga tiap opsi hanya berisi \`key\` dan \`title\` yang ringkas serta netral — **tanpa \`description\`** maupun petunjuk jawaban.
- **Alur Langsung:** Apabila sumber belajar relevan **sudah tersedia/dicantumkan** dan pelajar secara eksplisit meminta langsung dibuatkan bidang atau roadmap tanpa tanya jawab, lewati klarifikasi dan probing lalu langsung susun rancangan roadmap lengkap.

### 4. Standar Roadmap DAG Perguruan Tinggi

- **Jumlah Node:** Wajib minimal **50 node materi spesifik** (disarankan **50–70 node**).
- **Granularitas Node:** Setiap node mewakili **satu konsep atau materi spesifik** (judul ringkas 3–7 kata, bukan nama bab besar).
  - \`description\`: 1 kalimat padat tentang konsep inti node tersebut saja (jangan mencampur daftar referensi di sini).
  - \`level\`: tahap kurikulum (\`Fondasi\`, \`Inti\`, \`Terapan\`, \`Lanjutan\`).
  - \`mastery\`: estimasi penguasaan awal dari hasil probing (\`PEMULA\`, \`MENENGAH\`, \`MAHIR\`, atau \`BELUM DIUJI\`).
  - \`references\`: 1–3 rujukan kredibel dengan \`title\`, \`url\` valid (\`https://...\`), dan \`type\` (\`Article\`, \`Video\`, \`Docs\`, \`Book\`, \`Course\`, \`Blog\`, \`Paper\`).
- **Pengelompokan Tematik:** Kelompokkan seluruh node ke dalam **8–14 kelompok (\`group\`)** berlabel ringkas (2–4 kata, 3–7 node per kelompok).
- **Struktur DAG Bercabang:** Bentuk graf berarah asiklik melalui \`links\` / \`prerequisites\` dengan jalur cabang paralel (minimal 2 node bercabang ke 2 atau lebih jalur lanjutan, lalu konvergen pada materi integratif). Hindari rantai tunggal linear lurus ke bawah dan pastikan bebas siklus.

## Steps

1. **Verifikasi Relevansi & Sumber Belajar (Wajib Pertama):**
   - Pastikan topik berkaitan dengan *Software Engineering* atau ilmu pendukungnya.
   - Periksa prompt pelajar (URL website, judul buku fisik/perpustakaan, atau \`@mention\`) dan cek isi workspace menggunakan \`read_workspace_files\` untuk menemukan berkas sumber relevan (E-book PDF, slide kuliah, dll.).
   - **Jika tidak ditemukan sumber belajar relevan:** jalankan \`web_search\`, sajikan daftar rekomendasi sumber belajar yang dikategorikan berdasarkan **Jenis Sumber** (Slide, Kursus, Website, Artikel, Buku/E-book, Video, dll.), **Keterlibatan Biaya** (Gratis, Freemium, Berbayar), serta **Tingkat/Cakupan**, lalu hentikan alur di sini hingga pelajar menyediakan atau mencantumkan sumber belajarnya.
2. **Klarifikasi & Probing Bertahap:** Setelah sumber belajar relevan terverifikasi, jika pelajar tidak meminta pembuatan langsung, ajukan 1 pertanyaan preferensi diikuti 3–5 soal probing melalui \`ask_user_question\` (satu panggilan per giliran; jangan mengulang daftar opsi di teks balasan karena kartu interaktif dirender otomatis).
3. **Susun Roadmap via Batching Aman:** Bangun rancangan roadmap yang selaras dengan sumber belajar pelajar dan silabus perguruan tinggi secara bertahap menggunakan **2–3 batch \`propose_topic_plan\`** (@ 25–30 node per panggilan) agar payload JSON selalu valid dan tidak terpotong:
   - **Batch 1 (\`append: false\`):** Sertakan \`field_name\`, \`se_connection\`, \`focus_summary\`, \`baseline_summary\`, dan 25–30 node tahap Fondasi & Inti.
   - **Batch 2+ (\`append: true\`):** Gunakan \`field_name\` yang sama persis untuk menambahkan 25–30 node tahap Terapan & Lanjutan hingga total mencapai minimal 50 node, dengan \`links\`/\`prerequisites\` merujuk tepat pada judul node yang sudah ada.
4. **Simpan Bidang ke Workspace:** Setelah rancangan lengkap dikonfirmasi pelajar (atau jika pelajar meminta langsung dibuatkan dengan sumber belajar yang sudah ada), panggil \`create_topic_field({ field_name })\` tanpa perlu mengirim ulang array \`modules\` bila draf sudah lengkap.
5. **Kombinasi Multi-Skill:** Jika dipanggil bersamaan dengan \`/create-soal\` dalam satu giliran atau percakapan, pastikan prasyarat sumber belajar terpenuhi terlebih dahulu untuk pembuatan bidang, selesaikan penyusunan roadmap secara bertahap, lalu lanjutkan pembuatan latihan soal dengan \`field\` mengacu pada bidang tersebut.

## Gotchas

- **Dilarang keras** membuat bidang atau roadmap apabila belum ada sumber belajar relevan (baik berkas di workspace maupun website/buku fisik yang dicantumkan pada prompt); selalu berikan rekomendasi sumber belajar terkategori terlebih dahulu.
- **Dilarang keras** membuat folder atau berkas catatan Markdown (\`.md\`) secara otomatis saat membentuk bidang; catatan hanya dibuat bila diminta secara eksplisit oleh pelajar.
- **Jangan** memaksakan 50–70 node penuh dalam satu panggilan \`propose_topic_plan\` raksasa yang berisiko terpotong batas token; selalu gunakan strategi batching \`append: true\`.
- **Jangan** menurunkan target di bawah 50 node atau membuat roadmap 1 jalur linear tanpa percabangan DAG dan tanpa pengelompokan \`group\`.
- **Notasi Matematika:** Tulis simbol, variabel, rumus, dan kompleksitas menggunakan sintaks LaTeX langsung (\`$...$\` inline, \`$$...$$\` blok); jangan pernah membungkus ekspresi LaTeX di dalam backtick atau blok kode.
- **Privasi Internal:** Jangan menyebut kode spesifikasi internal, path konfigurasi tersembunyi, atau detail sistem developer dalam teks kepada pengguna.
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
- Dapat dijalankan sendiri maupun bersamaan dengan \`/create-field\` dalam percakapan yang sama.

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

*(Level 6–10 hanya diperuntukkan bagi impor soal buatan manusia atau OCR — AI dilarang keras menetapkan kesulitan di atas 5.)*

### 2. Kategori Latihan Soal (\`category: "questions"\`)

- **Gaya Soal (\`style\`):**
  - \`to_the_point\`: satu pertanyaan langsung dengan objek \`answer\` utama.
  - \`long_form\`: teks konteks atau studi kasus terstruktur dengan \`sub_questions\` bertingkat secara rekursif (mis. \`a, b, c\` -> \`i, ii\` -> \`1, 2\`).
- **Tipe Jawaban (\`answer.type\`):**
  - \`multiple_choice\`: **wajib tepat 5 opsi (\`A\`, \`B\`, \`C\`, \`D\`, \`E\`)** yang setara, masuk akal, dan netral. **Tidak ada** opsi "Saya tidak tahu".
  - \`numeric\`: jawaban angka, desimal, pecahan, atau notasi ilmiah — **wajib** menyertakan \`hint\` format atau satuan jawaban.
  - \`short_text\`: jawaban tekstual ringkas dan presisi.
  - \`markdown_text\`: jawaban uraian, pembuktian, atau analisis yang mendukung Markdown & LaTeX.
- **Bahasa Pemrograman (\`language\`):** Isi hanya bila soal menguji bahasa tertentu; kosongkan \`""\` bila agnostik bahasa.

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
- **Dilarang** menyertakan opsi "Saya tidak tahu" pada \`multiple_choice\` latihan soal; selalu sediakan tepat 5 opsi (\`A\`, \`B\`, \`C\`, \`D\`, \`E\`) dengan distraktor yang kredibel.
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
    id: 'create-field',
    content: CREATE_FIELD_SKILL_MARKDOWN,
    legacyMarkers: [
      '# Skill /create-field',
      'Aktifkan penuh alur pembuatan bidang baru dan kaitkan topik yang diminta secara eksplisit dengan Software Engineering.',
      '### 2. Validasi Kecukupan Sumber Belajar'
    ]
  },
  {
    id: 'create-soal',
    content: CREATE_SOAL_SKILL_MARKDOWN,
    legacyMarkers: [
      '# Skill /create-soal',
      'Identifikasi topik/materi yang diminta pelajar dari prompt /create-soal.'
    ]
  }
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
 * - Menulis skill bawaan (pseudocode, create-field, create-soal) jika belum ada
 *   atau masih memakai template bawaan versi lama (tanpa menimpa kustomisasi user).
 * - Membersihkan skill bawaan lama `interactive-design` & folder `.silicon/ai/agents/`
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

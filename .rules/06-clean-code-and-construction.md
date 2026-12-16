# Rule 06: Clean Code, Self-Documenting Construction, & Human Readability

> Aturan konstruksi perangkat lunak untuk memastikan seluruh kode yang ditulis AI maupun manusia tetap **sederhana, mudah dibaca, mudah di-debug, dan aman di-refactor**. Aturan ini melengkapi invarian keamanan, state, dan performa pada [Rule 05](./05-security-performance-and-code-quality.md).

---

## 1. Kebijakan Komentar Minimal & Anti-Noise

1. **Dilarang Menulis Komentar HTML Penanda Bagian di Komponen Svelte:**
   - **Dilarang** memenuhi markup `.svelte` dengan komentar struktural seperti `<!-- Header -->`, `<!-- Sidebar -->`, `<!-- Action Buttons -->`, `<!-- Modal Footer -->`, `<!-- List Item -->`, atau `<!-- Empty State -->`.
   - Jika sebuah template terasa terlalu panjang sehingga butuh komentar pembatas bagian, **pecah menjadi subkomponen bernama jelas** (`<PracticeHeader />`, `<EmptyPracticeState />`) atau gunakan elemen HTML semantik (`<header>`, `<nav>`, `<main>`, `<aside>`, `<section>`, `<footer>`).
2. **Dilarang Menulis Komentar Literal, Riwayat Diff, & Commented-Out Code:**
   - Jangan menulis komentar yang sekadar menerjemahkan sintaks kode ke bahasa manusia (`// set loading to true`, `// loop through items`, `// return hasil`).
   - Jangan meninggalkan catatan riwayat perubahan (`// tidak lagi memakai fallback lama`, `// fixed bug X`) atau blok kode yang di-comment-out (riwayat kode adalah tugas Git).
3. **Komentar Hanya Menjelaskan *Mengapa* (Intent & Non-Obvious Invariants):**
   - Komentar hanya bernilai jika menjelaskan **alasan teknis yang tidak terlihat dari kode**: invarian keamanan/konkurensi, *trade-off* performa, *edge case* OS/Windows/browser/library, atau kontrak protokol eksternal.
   - Setiap kali kode diubah, perbarui atau hapus komentar di sekitarnya agar tidak pernah ada komentar basi atau kontradiktif.

---

## 2. Self-Documenting Code

1. **Penamaan yang Mengungkapkan Niat (*Intent-Revealing Names*):**
   - Gunakan nama yang langsung menjelaskan *apa* atau *tujuan* tanpa perlu membaca isi implementasinya.
   - Boolean wajib menggunakan prefiks predikat yang jelas (`is*`, `has*`, `can*`, `should*`).
   - Fungsi wajib diawali kata kerja yang mencerminkan efeknya secara jujur: `get*`/`find*`/`parse*`/`compute*` untuk operasi murni/baca, `persist*`/`save*`/`delete*`/`sync*` untuk operasi mutasi/I/O.
   - Hindari nama generik atau singkatan ambigu (`data`, `item`, `temp`, `res`, `val`, `mgr`, `handleClick2`) kecuali pada variabel iterator/lambda yang sangat lokal dan jelas konteksnya.
2. **Ekstrak Kondisi Kompleks & Nilai Ajaib (*Magic Values*):**
   - Pindahkan *magic numbers* dan *magic strings* ke konstanta bernama eksplisit di atas modul (mis. `AUTOSAVE_DEBOUNCE_MS`, `MAX_AI_PRACTICE_DIFFICULTY`).
   - Ekstrak ekspresi kondisi dengan > 2 klausa logika ke variabel atau fungsi predikat bernama jelas (`const canSubmitSolution = ...`) daripada menumpuk operator `&&`/`||` di dalam `if` atau `{#if ...}`.
3. **Parameter Fungsi yang Mudah Dibaca:**
   - Jika fungsi menerima lebih dari **3 parameter** atau memiliki beberapa argumen boolean, gunakan *options object* dengan destrukturisasi (`saveWorkspaceNote({ workspacePath, relativePath, content })`) agar sisi pemanggil (*caller*) langsung terbaca tanpa menebak urutan argumen.

---

## 3. Prinsip Pemrograman Inti

1. **KISS (*Keep It Simple, Stupid*):**
   - Pilih solusi paling langsung, eksplisit, dan mudah dilacak yang memenuhi kebutuhan.
   - Hindari *clever one-liners*, *nested ternary*, atau lapisan abstraksi berlebihan yang memaksa pembaca melompat ke 5 file hanya untuk memahami 10 baris logika.
2. **YAGNI (*You Aren't Gonna Need It*):**
   - Jangan menambahkan opsi konfigurasi, parameter "untuk masa depan", *hook* ekstensi, atau kelas/factory abstrak yang belum memiliki pemanggil nyata saat ini.
3. **DRY + *Rule of Three*:**
   - **Wajib DRY** untuk invarian bisnis, keamanan, parser, dan kontrak data (*Single Source of Truth* — mis. `pathGuard.js`, `atomicFile.js`, `safeLink.js`).
   - **Hindari abstraksi prematur** pada komponen UI atau utilitas kecil yang baru muncul 2 kali dan berpotensi berkembang ke arah berbeda; tunggu pola berulang nyata (*Rule of Three*) agar tidak menciptakan *wrong abstraction* penuh flag boolean.
4. **SRP (*Single Responsibility*) & Kohesi Tinggi:**
   - Pisahkan **logika murni** (`src/main/utils/`, `src/renderer/src/lib/`) dari **orkestrasi I/O, IPC, dan rendering UI**.
   - Satu komponen/modul memiliki satu tanggung jawab domain yang jelas; jika sebuah fungsi melakukan "validasi + transformasi + simpan ke disk + format respons UI", pecah menjadi langkah-langkah kecil yang kohesif.
5. **POLA (*Principle of Least Astonishment*):**
   - Kode harus berperilaku persis seperti yang tersirat dari namanya. Fungsi baca tidak boleh memodifikasi state global/disk, dan fungsi helper tidak boleh memutasi objek argumen secara diam-diam.

---

## 4. Prioritas Readability & Debuggability

1. **Alur Kontrol Datar (*Guard Clauses & Early Return*):**
   - Tangani kondisi tidak valid, kosong, atau gagal di awal fungsi dengan `return` / `throw` cepat.
   - Jaga kedalaman indentasi maksimal **3 tingkat**; jika lebih dalam, ekstrak fungsi pembantu bernama jelas.
2. **Ukuran Fungsi & Struktur File Konsisten:**
   - Jaga fungsi tetap fokus (target ideal <= 40–50 baris) pada satu tingkat abstraksi yang sama.
   - Ikuti urutan konsisten pada komponen Svelte: `<script module>` (jika ada) -> `<script>` (`imports`, `$props`, `$state`, `$derived`, *helper/handlers*, `onMount`/`$effect`) -> markup bersih -> `<style>` minimal.
   - Patuhi batas ukuran file di [Rule 05](./05-security-performance-and-code-quality.md) (peringatan lunak > 600 baris, wajib pecah > 1.000 baris).
3. **Fail Fast & Error yang Mudah Di-debug:**
   - Validasi input di batas masuk (*boundary* IPC/service/parser) agar bug gagal cepat di titik sumbernya, bukan memicu `undefined` beberapa lapis kemudian.
   - **Dilarang keras** menelan error diam-diam (`catch {}` kosong atau `.catch(() => {})`). Laporkan atau teruskan error dengan konteks operasi yang jelas untuk debugging (tetap patuhi larangan membocorkan secret/path/identifier internal ke UI pengguna).
4. **Deterministik & Mudah Diuji (*Testable by Design*):**
   - Alirkan data secara eksplisit lewat parameter dan nilai balik (*return value*), bukan lewat variabel global tersembunyi.
   - Pastikan logika non-trivial dapat diuji langsung melalui unit test (`node --test tests/*.test.mjs`) tanpa harus menyalakan Electron.
5. ***Boy Scout Rule* yang Terkendali:**
   - Saat mengubah suatu file, bersihkan komentar noise, impor tak terpakai, atau *dead code* di sekitar blok yang disentuh, tanpa mencampur refactor masif yang tidak relevan dengan tujuan perubahan.

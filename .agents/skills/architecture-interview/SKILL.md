---
name: architecture-interview
description: >-
  Mewawancarai pengguna secara terstruktur dan iteratif terkait keputusan arsitektur,
  batas modul, state machine, kontrak data/IPC, keamanan, dan performa sebelum menulis kode
  agar desain lebih spesifik dan mencegah code smell serta design smell sejak awal.
  Aktifkan skill ini saat pengguna meminta perencanaan/desain fitur baru, refactoring besar,
  pemecahan God-File, penambahan IPC/AI tool/ACP, atau secara eksplisit meminta diwawancarai
  tentang arsitektur dan desain.
---

# Architecture & Design Interview Skill (Anti Code & Design Smell)

Skill ini memandu agen melakukan **wawancara arsitektur dan desain yang tajam, berbasis risiko, dan tidak bertele-tele** sebelum menyentuh kode. Tujuannya adalah mengunci keputusan desain yang paling mahal diubah di kemudian hari sehingga implementasi bebas dari *design smell* (God-File, *boolean soup*, *write-on-read*, *leaky abstraction*, *silent fallback*) dan *code smell*.

> Selaras dengan invarian proyek di [`AGENTS.md`](../../../AGENTS.md), [`.rules/05-security-performance-and-code-quality.md`](../../../.rules/05-security-performance-and-code-quality.md), dan [`.rules/06-clean-code-and-construction.md`](../../../.rules/06-clean-code-and-construction.md).

---

## 1. Aturan Main Wawancara

1. **Riset Codebase Dulu, Baru Bertanya:**
   - Sebelum mengajukan satu pun pertanyaan, baca file terkait di `src/`, `.rules/`, atau `notebook-app/` agar tidak menanyakan fakta yang sudah ada di kode (nama service, struktur IPC, skema JSON, dll.).
2. **Maksimal 2–4 Pertanyaan Terfokus per Putaran:**
   - Jangan membanjiri pengguna dengan 15 pertanyaan sekaligus. Kelompokkan pertanyaan paling berdampak tinggi terlebih dahulu, lalu dalami berdasarkan jawaban pengguna (biasanya 1–3 putaran sudah cukup).
   - Gunakan tool `ask_question` saat keputusan memiliki 2–4 opsi arsitektur yang jelas — **selalu sertakan rekomendasi `(Recommended)` beserta alasan singkat/trade-off**. Gunakan teks biasa untuk pertanyaan terbuka yang membutuhkan konteks domain.
3. **Berbasis Risiko (*Risk-Driven*), Bukan Daftar Periksa Kaku:**
   - Lewati dimensi yang tidak relevan dengan fitur yang sedang dirancang (mis. jangan tanyakan soal `d3-force` jika fitur hanya menyentuh service backend).
   - Fokus pada hal-hal yang paling sering memicu *smell*: kepemilikan state, batas modul, trust boundary, konkurensi, dan perilaku saat gagal.
4. **Tantang Asumsi Secara Konstruktif (*Challenge Smells Early*):**
   - Jika jawaban pengguna mengarah pada *design smell* (mis. menambah fitur besar ke mega-file > 1.000 baris, mencampur baca & tulis, atau memakai fallback diam-diam), tunjukkan konsekuensi konkretnya secara singkat dan tawarkan alternatif yang lebih bersih.
5. **Kunci dengan Design Brief Sebelum Implementasi:**
   - Begitu seluruh keputusan kritis jelas, rangkum hasilnya dalam **Design Brief Ringkas** (Bagian 3) dan minta konfirmasi pengguna sebelum mulai menulis kode.

---

## 2. Enam Dimensi Wawancara Anti-Design-Smell

Pilih pertanyaan yang relevan dari 6 dimensi berikut sesuai cakupan tugas:

### Dimensi 1 — Batas Domain & Dekomposisi Modul
*Mencegah: God-File (> 600 / > 1.000 baris), pelanggaran SRP, logika bisnis tercampur di komponen Svelte.*
- **Pertanyaan kunci:**
  - Fitur ini berdiri sebagai modul/subkomponen terpisah, atau memperluas fitur yang sudah ada? Jika memperluas mega-file eksisting, bagian mana yang harus diekstrak menjadi modul murni (`src/main/utils/` atau `src/renderer/src/lib/`) terlebih dahulu?
  - Apa batas tegas *scope* sekarang vs yang sengaja ditunda (*Non-Goals / YAGNI*) agar tidak membuat abstraksi spekulatif?

### Dimensi 2 — State Machine & Siklus Hidup UI/Proses
*Mencegah: Boolean soup (`isA && !isB && hasC`), temporal sentinel (`skipNext*`, `nextModeOverride`), stuck flag, race condition async.*
- **Pertanyaan kunci:**
  - Apa saja **state eksklusif** yang mungkin dialami fitur ini (mis. `idle | loading | ready | editing | error`) dan transisi mana yang valid vs dilarang?
  - Apa yang harus terjadi bila pengguna **berpindah tab/workspace, membatalkan operasi, atau menutup jendela** saat proses async sedang berjalan (batal total, abaikan respons lama via `requestSeq`, atau flush otomatis)?
  - Apakah ada state progresif yang tidak boleh mundur (mis. tahap yang sudah `unlocked`/`solved`)?

### Dimensi 3 — Kontrak Data, Penyimpanan, & Konkurensi
*Mencegah: Write-on-read, lost-update race di luar `withFileLock`, cache poisoning, duplikasi sumber kebenaran.*
- **Pertanyaan kunci:**
  - Di mana **Single Source of Truth** data ini disimpan (memori sesi, `.silicon/*.json`, berkas user di workspace, atau `userData`)?
  - Operasi mana yang murni **read-only** (dilarang menulis/migrasi/mutasi) dan operasi mana yang **mutasi** (wajib `withFileLock` + `writeJsonAtomic`)?
  - Jika dua operasi mengubah data yang sama secara bersamaan, strategi resolusi mana yang diinginkan (antre di mutex, *last-write-wins* dengan `reqSeq`, atau tolak konflik)?

### Dimensi 4 — Trust Boundary, IPC, & Keamanan
*Mencegah: Arbitrary path access, SSRF/protocol bypass, kebocoran data sensitif lewat IPC, otorisasi berbasis input tak tepercaya.*
- **Pertanyaan kunci:**
  - Data apa yang berasal dari sumber tak tepercaya (renderer IPC, file workspace eksternal, respons/metadata agen ACP, atau input user) dan validasi *fail-closed* apa yang wajib di Main Process?
  - Adakah field internal/rahasia (seperti hidden test case, credential/env terenkripsi, atau path `.silicon/`) yang **wajib disensor** sebelum dikirim ke renderer atau ditampilkan di UI?
  - Apakah fitur ini melibatkan eksekusi proses, akses filesystem, URL eksternal, atau render HTML (`{@html}`/`innerHTML`)?

### Dimensi 5 — Kebijakan Kegagalan & Transparansi UX
*Mencegah: Silent fallback (`.catch(() => {})`, template statis palsu, URL sintetis), kebocoran kode internal (`FR-XX-XX`, ID mentah) di UI.*
- **Pertanyaan kunci:**
  - Jika ketergantungan utama gagal (koneksi, agen ACP belum login/timeout, file rusak, atau dynamic import gagal), apa perilaku jujur yang diharapkan pengguna dan aksi pemulihan apa yang tersedia (mis. *Coba Lagi*, *Buka Setelan*)?
  - Untuk kondisi *empty state* atau *loading*, informasi kontekstual apa yang paling membantu pengguna tanpa menggunakan placeholder wireframe (`border-dashed`)?

### Dimensi 6 — Anggaran Performa & Ergonomi
*Mencegah: `JSON.parse(JSON.stringify)` per keystroke, full-DOM walk ganda, bundle chunk > 1.5 MB, re-render tanpa throttle.*
- **Pertanyaan kunci:**
  - Apakah fitur ini berjalan di **hot path** (setiap keystroke, streaming token, drag/pan/zoom 60fps, atau scan seluruh workspace) atau **cold path** (aksi tombol sesekali)?
  - Apakah fitur membawa dependensi berat yang wajib di-*lazy-load* atau data besar yang wajib memakai `$state.raw` / rAF throttling / structural sharing?

---

## 3. Output Wajib: Design Brief Ringkas (Sebelum Menulis Kode)

Setelah wawancara selesai, sajikan rangkuman ringkas berikut untuk disetujui pengguna sebelum implementasi:

```markdown
### Design Brief — <Nama Fitur / Refactor>

1. **Tujuan & Batas Ruang Lingkup (In-Scope vs Non-Goals / YAGNI)**
   - In-Scope: ...
   - Non-Goals (tidak dikerjakan sekarang): ...
2. **Peta Modul & Batas Tanggung Jawab (Anti God-File)**
   - Pure logic / utilitas: `<path>` — ...
   - Service / IPC / Side effects: `<path>` — ...
   - UI / Subkomponen: `<path>` — ...
3. **State Machine & Penanganan Konkurensi**
   - State eksplisit: `stateA | stateB | ...`
   - Guard async / lock: `requestSeq`, `withFileLock`, cleanup `onDestroy`/`window.blur`.
4. **Kontrak Data, Keamanan, & Fail-Closed**
   - Validasi input/path/URL & field yang disensor dari IPC: ...
   - Perilaku saat error (Zero-Fallback) & aksi pemulihan: ...
5. **Anggaran Performa & Verifikasi**
   - Optimasi hot-path (jika ada): ...
   - Rencana uji (`tests/*.test.mjs` & skenario manual): ...
```

---

## 4. Transisi ke Tahap Berikutnya

1. Minta pengguna menyetujui (atau mengoreksi) **Design Brief** sebelum mengedit file proyek.
2. Saat mulai mengimplementasikan, ikuti panduan [`clean-construction`](../clean-construction/SKILL.md) agar struktur kode tetap bersih dan *self-documenting*.
3. Setelah implementasi selesai, lakukan audit hasil menggunakan [`code-review`](../code-review/SKILL.md).

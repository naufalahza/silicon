# Rule 04: AI Agents, Skills (`SKILL.md`), Tools, & Guardrails

> Mengacu pada [`notebook-app/app-spec.md`](../notebook-app/app-spec.md), [`notebook-app/syntax.md`](../notebook-app/syntax.md), dan [`notebook-app/functional-requirements.md`](../notebook-app/functional-requirements.md).

## 1. Orkestrasi AI Agents (`.app/ai/agents/`)
Sesuai struktur Workspace pada `notebook-app/syntax.md` dan daftar kebutuhan fungsional pada `notebook-app/functional-requirements.md`, sistem mengoordinasikan agen-agen AI berikut di dalam `.app/ai/agents/`:

1. **`TEACHING_AGENT.md`:**
   - Mengaitkan setiap **Field** yang dipelajari dengan penerapannya dalam *Software Engineering* (termasuk dalam konteks **SE Career Learning Path**: *Backend Engineer*, *DevOps*, *Quantitative Developer*, *AI Engineer*, *Game Developer*).
   - Membuat silabus dan **Roadmap** berdasarkan kurikulum yang sudah terpercaya dan efektif dalam pendidikan perguruan tinggi.
   - Melakukan evaluasi awal (*probing* 5–10 soal dasar) untuk memetakan pemahaman awal dan mencari lubang pemahaman pelajar.
   - **Discovery-Based Learning:** AI **tidak membuat materi secara langsung**, melainkan memandu pelajar mencari materi (membaca artikel/buku atau menonton video dari sumber yang direkomendasikan) dan memandu pelajar membuat ringkasan catatan (**Node**).
   - **Project-Based Learning:** Merekomendasikan proyek perangkat lunak yang spesifikasinya dapat diatur (estimasi waktu, framework, bahasa pemrograman) serta memandu dan memberi feedback tanpa membuat keseluruhan proyek.
2. **`RESEARCH_AGENT.md`:**
   - Meneliti tiap materi secara mendalam, mencari referensi/bacaan eksternal yang valid dan kredibel (silabus universitas, dokumentasi, buku, video, atau file di `sources/`), serta memastikan kebenaran konten.
3. **`CODING_AGENT.md`:**
   - Membuat soal **Latihan Coding** (`practice/coding/`) berdasarkan pilihan catatan beserta *test case*.
   - Mengeksekusi script terminal untuk menguji solusi kode pelajar dan memberikan review/feedback.
   - Membuat aplikasi **Streamlit** sederhana untuk visualisasi atau simulasi interaktif konsep perangkat lunak.
   - Membimbing aspek teknis/kode pada pengerjaan **Project** tanpa menuliskan seluruh kode proyek.
4. **`EVALUATION_AGENT.md`:**
   - Men-generate soal latihan (`practice/questions/`) dan studi kasus (`practice/study_cases/`) menggunakan sintaks YAML `~~~question` berdasarkan pilihan catatan.
   - Mengecek jawaban pelajar secara akurat, menilai catatan **Blurt** sementara untuk memberi feedback, serta memperbarui performa pelajar pada *Radar Chart*.

## 2. Standar Struktur AI Skills (`.app/ai/skills/<skill-name>/SKILL.md`)
Setiap skill di dalam `.app/ai/skills/` (seperti `pseudocode/SKILL.md`, `interactive-design/SKILL.md`, dll.) disimpan dalam subdirektori tersendiri dan dapat dikelola melalui **Settings -> AI -> Skills**:

```markdown
---
name: nama-skill-kebab-case
description: Deskripsi singkat kapan dan untuk tugas apa skill ini digunakan oleh Agent.
agents:
  - TEACHING_AGENT
  - RESEARCH_AGENT
  - CODING_AGENT
tools:
  - read_file
  - write_file
---

# Nama Skill

## Tujuan & Pedoman Eksekusi
Instruksi spesifik, batasan pedagogis, dan standar output yang wajib diikuti oleh Agent.
```

## 3. Spesifikasi Lima AI Tools (`notebook-app/app-spec.md`)
AI dilengkapi akses ke 5 tools utama yang dikelola oleh Main Process Electron:
1. **Baca File (`read_file`):** Membaca file catatan (`notes/`), soal latihan (`practice/`), referensi eksternal (`sources/`), proyek (`projects/`), dan definisi skill/agent (`.app/ai/`).
2. **Tulis File (`write_file`):** Menulis/memperbarui silabus, roadmap, soal latihan (`~~~question`), boilerplate latihan coding, serta hasil evaluasi di dalam Workspace.
3. **Pencarian Web (`web_search`):** Mencari kurikulum perguruan tinggi, dokumentasi teknis, dan sumber bacaan/video eksternal.
4. **Eksekusi Script Terminal (`execute_terminal_script`):** Menjalankan perintah terminal, compiler, atau test script sesuai sistem operasi pengguna.
5. **Membuat Aplikasi Streamlit Sederhana (`create_streamlit_app`):** Menulis dan menjalankan aplikasi **Streamlit** sederhana untuk mendemonstrasikan konsep algoritma, pemrosesan data, atau simulasi interaktif kepada pelajar.

## 4. Pengaturan Provider AI, Isolasi Data Internal, & Guardrails
- **Cloud & Local AI Providers:**
  - Mendukung autentikasi pada provider Cloud (**Anthropic**, **OpenAI**, **Google**).
  - Mendukung penggunaan AI lokal melalui **Ollama** atau **llama.cpp (`llama.app`)**.
  - Menyediakan interface pilihan model AI dan level *thinking* pada setiap aspek penggunaan AI.
- **Larangan Eksposur Metadata Internal Sistem oleh AI maupun UI:**
  - Baik antarmuka frontend maupun output teks dari AI Agent **DILARANG KERAS** menyebutkan kode Functional Requirement (`FR-01-01` s/d `FR-03-16`), nama file internal (`.app/ai/agents/TEACHING_AGENT.md`, `settings.json`), atau istilah internal dokumen spesifikasi kepada pengguna akhir.
  - Saat menampilkan log aktivitas agen di UI (seperti pada tahap probing/chat), tampilkan deskripsi aktivitas yang bersih dan natural bagi pengguna (contoh: `"Menjelajahi web..."`, `"Mencari referensi kurikulum..."`, `"Membuat rencana pembelajaran..."`), bukan log teknis internal.
- **Transparansi Mutlak & Kebijakan Zero-Fallback:**
  - Sistem dilarang keras menyembunyikan kegagalan AI dengan berpindah diam-diam ke bank soal lokal offline atau respons AI tiruan (*canned/mock response*).
  - Jika inferensi AI gagal, tampilkan pesan error yang transparan dan ramah pengguna (menjelaskan provider mana yang gagal dan langkah perbaikannya di Settings).
- **Pembatasan Topik:** Sistem wajib membatasi AI agar tidak men-generate hal yang tidak ada hubungannya dengan topik pembelajaran atau *Software Engineering*.
- **Evaluasi Akurat Tanpa Kunci Jawaban Hardcoded:** Pemeriksaan jawaban soal dan blurting wajib dilakukan secara akurat melalui analisis AI / eksekusi test script, bukan kunci jawaban statis yang di-*hard-code*.
- **Peringatan Limit Penggunaan:** Sistem memberi peringatan ketika mencapai atau mendekati limit penggunaan AI provider.
